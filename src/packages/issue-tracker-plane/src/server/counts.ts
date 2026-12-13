import type { PlaneClient } from "@makeplane/plane-node-sdk";

// Plane omits counts on ordinary lists. Reuse totals observed by this credential,
// including across module and project views, without a comments request per row.
const totals = new WeakMap<PlaneClient, Map<string, { count: number; expires: number }>>();
const lifetime = 60_000;
const maxItems = 1_000;

export function recordCommentTotal(client: PlaneClient, key: string, count: number) {
  if (!Number.isSafeInteger(count) || count < 0) return;
  let cache = totals.get(client);
  if (!cache) {
    cache = new Map();
    totals.set(client, cache);
  }
  cache.delete(key);
  if (cache.size >= maxItems) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(key, { count, expires: performance.now() + lifetime });
}

export function recordCommentCreated(client: PlaneClient, key: string) {
  // A successful POST adds one to a known count. It cannot establish the
  // total by itself and must not extend the lifetime of a previous snapshot.
  const entry = totals.get(client)?.get(key);
  if (entry && entry.expires > performance.now()) entry.count++;
}

export function commentTotal(client: PlaneClient, key: string, reported?: unknown) {
  if (typeof reported === "number") recordCommentTotal(client, key, reported);
  const entry = totals.get(client)?.get(key);
  return entry && entry.expires > performance.now() ? entry.count : undefined;
}
