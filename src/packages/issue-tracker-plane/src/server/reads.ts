import { HttpError } from "@makeplane/plane-node-sdk";

const minute = 60_000;
const maxWait = 5000;

function lifetime(path: string) {
  if (path.endsWith("/project-members/")) return minute;
  if (/\/(?:users\/me|projects\/[^/]+(?:\/(?:labels|states))?)\/$/.test(path)) return 5 * minute;
  return 0;
}

function delay(header: string | null, attempt: number) {
  if (header) {
    if (/^\d+$/.test(header)) return Number(header) * 1000;
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  }
  return 500 * 2 ** attempt + Math.floor(Math.random() * 250);
}

// One instance per credential. Never cache issue bodies or lists after completion.
export class PlaneReads {
  private readonly pending = new Map<string, Promise<unknown>>();
  private readonly cache = new Map<string, { expires: number; value: unknown }>();
  private resumeAt = 0;

  async read<T>(url: URL, load: () => Promise<T>): Promise<T> {
    const key = url.href;
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value as T;
    const pending = this.pending.get(key);
    if (pending) return pending as Promise<T>;
    const request = load();
    this.pending.set(key, request);
    try {
      const value = await request;
      const ttl = lifetime(url.pathname);
      if (ttl && this.pending.get(key) === request) {
        this.cache.delete(key);
        if (this.cache.size >= 256) this.cache.delete(this.cache.keys().next().value ?? "");
        this.cache.set(key, { value, expires: Date.now() + ttl });
      }
      return value;
    } finally {
      if (this.pending.get(key) === request) this.pending.delete(key);
    }
  }

  afterWrite() {
    // A read started before the mutation must never satisfy a subsequent read.
    this.pending.clear();
  }

  async send(method: string, fetchOnce: () => Promise<Response>) {
    const deadline = Date.now() + maxWait;
    for (let attempt = 0; ; attempt++) {
      while (this.resumeAt > Date.now()) {
        if (this.resumeAt > deadline || method !== "GET")
          throw new HttpError("Plane rate limit reached", 429);
        await new Promise((resolve) => setTimeout(resolve, this.resumeAt - Date.now()));
      }
      const response = await fetchOnce();
      if (response.status !== 429) return response;
      const wait = delay(response.headers.get("retry-after"), attempt);
      this.resumeAt = Math.max(this.resumeAt, Date.now() + wait);
      if (method !== "GET" || attempt >= 2 || this.resumeAt > deadline) return response;
      await response.body?.cancel();
    }
  }
}
