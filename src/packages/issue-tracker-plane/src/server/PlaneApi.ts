import {
  BaseResource,
  HttpError,
  type PaginatedResponse,
  PlaneClient,
  type User,
} from "@makeplane/plane-node-sdk";
import { type IssueActor, IssueTrackerKind } from "@t3tools/contracts";
import {
  type IssueTrackerCredential,
  IssueTrackerError,
} from "@t3tools/source-control-core/server/IssueTracker";
import { IssueTrackerHost } from "@t3tools/source-control-core/server/IssueTrackerHost";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { PlaneReads } from "./reads.ts";
import { parseScope } from "./scopes.ts";

const isTrackerError = Schema.is(IssueTrackerError);
export const kind = IssueTrackerKind.make("plane");
const slug = /^[a-zA-Z0-9_-]+$/;
export const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function failure(operation: string, reason: IssueTrackerError["reason"], detail: string) {
  return new IssueTrackerError({ tracker: kind, operation, reason, detail });
}

function toError(operation: string, error: unknown) {
  if (isTrackerError(error)) return error;
  const status = error instanceof HttpError ? error.statusCode : null;
  switch (status) {
    case 400:
    case 422:
      return failure(
        operation,
        "failed",
        operation === "listIssues"
          ? "Plane rejected the query. Check your PQL and filters."
          : "Plane rejected these fields. Check your project settings.",
      );
    case 401:
      return failure(operation, "unauthenticated", "Check the Plane API key.");
    case 403:
      return failure(operation, "failed", "Plane denied access to this resource.");
    case 404:
      return failure(operation, "not-found", "Plane resource not found.");
    case 429:
      return failure(operation, "rate-limited", "Plane rate limit reached. Retry later.");
    default:
      return failure(
        operation,
        "failed",
        "Plane request failed. Check the instance, permissions and input.",
      );
  }
}

// SDK v1 uses global Axios defaults. Keep the SDK paths and authentication but
// never forward X-API-Key through redirects, or alter another account's transport.
class PlaneTransport extends BaseResource {
  private readonly reads = new PlaneReads();
  override async get<T>(path: string, params?: Record<string, unknown>): Promise<T> {
    return this.send<T>("GET", path, undefined, params);
  }
  override post<T>(path: string, data?: unknown) {
    return this.send<T>("POST", path, data);
  }
  override patch<T>(path: string, data?: unknown) {
    return this.send<T>("PATCH", path, data);
  }
  private async send<T>(
    method: string,
    path: string,
    data?: unknown,
    params?: Record<string, unknown>,
  ): Promise<T> {
    const url = new URL(this.buildUrl(path));
    for (const [key, value] of Object.entries(params ?? {})) {
      if (value != null) url.searchParams.set(key, String(value));
    }
    const load = () => this.fetchJson<T>(method, url, data);
    return method === "GET" ? this.reads.read(url, load) : load();
  }
  private async fetchJson<T>(method: string, url: URL, data?: unknown): Promise<T> {
    const response = await this.reads.send(method, () =>
      // oxlint-disable-next-line effecttsgo/global-fetch -- The SDK expects a Promise transport with explicit redirect denial.
      fetch(url, {
        method,
        headers: { ...this.getHeaders(), "Content-Type": "application/json" },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      }),
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new HttpError("Plane request failed", response.status);
    }
    if (method !== "GET") this.reads.afterWrite();
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }
}

function connect(credential: IssueTrackerCredential) {
  const origin = URL.parse(credential.fields.baseUrl ?? "");
  const workspace = credential.fields.workspace ?? "";
  if (
    origin?.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    !slug.test(workspace)
  ) {
    throw failure("connect", "failed", "Enter an HTTPS Plane origin and a workspace slug.");
  }
  const client = new PlaneClient({ baseUrl: origin.origin, apiKey: credential.token });
  const transport = new PlaneTransport(client.config);
  const get = transport.get.bind(transport);
  for (const resource of [
    client.workspace,
    client.projects,
    client.modules,
    client.users,
    client.labels,
    client.states,
    client.workItems,
    client.workItems.comments,
    client.workItems.activities,
  ]) {
    Object.assign(resource, {
      get,
      post: transport.post.bind(transport),
      patch: transport.patch.bind(transport),
    });
  }
  const site = origin.origin === "https://api.plane.so" ? "https://app.plane.so" : origin.origin;
  return {
    client,
    workspace,
    site,
    identifiers: new Map<string, { id: string; expires: number }>(),
  };
}

export type Connection = ReturnType<typeof connect>;

export function account(user: User) {
  if (!user.id) throw new Error("Missing Plane user ID");
  return user.id;
}

// Like Linear and Jira, give shared issue widgets a human-readable login.
export function toActor(user?: User, site?: string): IssueActor {
  const avatar = user?.avatar_url ? URL.parse(user.avatar_url, site) : null;
  const fullName = [user?.first_name, user?.last_name].filter(Boolean).join(" ").trim();
  const login = [user?.display_name?.trim(), fullName].find((value) => value && !uuid.test(value));
  return {
    login: login || "Unknown user",
    name: fullName && !uuid.test(fullName) ? fullName : null,
    avatarUrl:
      avatar?.protocol === "https:" && !avatar.username && !avatar.password ? avatar.href : null,
  };
}

export function next<T>(page: PaginatedResponse<T>, previous?: string) {
  return page.next_page_results !== false && page.next_cursor && page.next_cursor !== previous
    ? page.next_cursor
    : null;
}

export async function collect<T>(
  read: (params: {
    limit: number;
    per_page: number;
    cursor?: string;
  }) => Promise<PaginatedResponse<T>>,
) {
  const results: T[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const page: PaginatedResponse<T> = await read({
      limit: 100,
      per_page: 100,
      ...(cursor ? { cursor } : {}),
    });
    if (cursor) seen.add(cursor);
    results.push(...page.results);
    cursor = next(page, cursor ?? undefined);
  } while (cursor && !seen.has(cursor));
  return results;
}

export async function resolveKey(
  { client, workspace, identifiers }: Connection,
  scope: string,
  key: string,
) {
  const { projectId } = parseScope(scope);
  if (uuid.test(key)) return key;
  if (/^[A-Za-z0-9_][A-Za-z0-9_-]*-[1-9][0-9]*$/.test(key)) {
    const name = key.toUpperCase();
    const cacheKey = `${projectId}/${name}`;
    const entry = identifiers.get(cacheKey);
    if (entry && entry.expires > Date.now()) return entry.id;
    const item = await client.workItems.retrieveByIdentifier(workspace, name);
    if (item.project === projectId && uuid.test(item.id)) {
      if (identifiers.size >= 512) identifiers.delete(identifiers.keys().next().value ?? "");
      identifiers.set(cacheKey, { id: item.id, expires: Date.now() + 300_000 });
      return item.id;
    }
  }
  throw failure("resolveKey", "not-found", "The issue does not belong to this Plane project.");
}

export const make = Effect.gen(function* () {
  const host = yield* IssueTrackerHost;
  // Driver instances can serve several accounts. Reuse only an exact credential match.
  const connections: { credential: IssueTrackerCredential; connection: Connection }[] = [];
  function connectionFor(current: IssueTrackerCredential) {
    const match = connections.find(
      ({ credential }) =>
        credential.token === current.token &&
        credential.fields.baseUrl === current.fields.baseUrl &&
        credential.fields.workspace === current.fields.workspace,
    );
    if (match) return match.connection;
    const connection = connect(current);
    if (connections.length >= 8) connections.shift();
    connections.push({ credential: current, connection });
    return connection;
  }
  function request<A>(
    operation: string,
    run: (connection: Connection) => Promise<A>,
    probe?: IssueTrackerCredential,
  ) {
    const credential = probe ? Effect.succeedSome(probe) : host.credentials.get(kind);
    return credential.pipe(
      Effect.flatMap((option) =>
        Effect.tryPromise({
          try: async () => {
            if (Option.isNone(option))
              throw failure(operation, "unauthenticated", "Connect Plane in Settings.");
            return run(probe ? connect(option.value) : connectionFor(option.value));
          },
          catch: (error) => toError(operation, error),
        }),
      ),
    );
  }
  return request;
});
export type Request = Effect.Success<typeof make>;
