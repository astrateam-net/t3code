import type { PlaneClient, State, WorkItemActivity } from "@makeplane/plane-node-sdk";
import type { IssueActor, IssueEvent } from "@t3tools/contracts";
import { type Connection, uuid } from "./PlaneApi.ts";

type HistoryContext = {
  actor: (id: string) => IssueActor;
  workflow: readonly Pick<State, "id" | "group" | "name">[];
};

export function toEvents(rows: readonly WorkItemActivity[], meta: HistoryContext): IssueEvent[] {
  const events: IssueEvent[] = [];
  const seen = new Set<string>();
  const byId = new Map(meta.workflow.map((s) => [s.id, s]));
  const closed = (group?: string) => group === "completed" || group === "cancelled";
  for (const row of rows) {
    if (!row.id || seen.has(row.id) || row.deleted_at || !row.created_at || row.verb !== "updated")
      continue;
    const time = Date.parse(row.created_at);
    if (!Number.isFinite(time)) continue;
    seen.add(row.id);
    const actor = row.actor ? meta.actor(row.actor) : null;
    const add = (kind: IssueEvent["kind"], detail: string | null) => {
      events.push({
        id: `${row.id}:${kind}`,
        kind,
        actor,
        detail,
        createdAt: new Date(time).toISOString(),
      });
    };
    const before = row.old_value?.trim() || null;
    const after = row.new_value?.trim() || null;
    const oldId = row.old_identifier;
    const newId = row.new_identifier;
    if (oldId && newId ? oldId === newId : before === after && !oldId && !newId) continue;
    switch (row.field) {
      case "state": {
        const from = oldId ? byId.get(oldId) : meta.workflow.find((s) => s.name === before);
        const to = newId ? byId.get(newId) : meta.workflow.find((s) => s.name === after);
        const wasClosed = closed(from?.group);
        const isClosed = closed(to?.group);
        const name = after && !uuid.test(after) ? after : to?.name;
        if (name)
          add(
            isClosed && !wasClosed
              ? "closed"
              : from && to && wasClosed && !isClosed
                ? "reopened"
                : "state-changed",
            name,
          );
        break;
      }
      case "name":
        if (after) add("renamed", after);
        break;
      case "labels":
        if (before || oldId) add("unlabeled", before && !uuid.test(before) ? before : null);
        if (after || newId) add("labeled", after && !uuid.test(after) ? after : null);
        break;
      case "assignees": {
        const person = (value: string | null, id?: string) => {
          if (value && !uuid.test(value)) return value;
          const login = id ? meta.actor(id).login : null;
          return login === "Unknown user" ? null : login;
        };
        if (before || oldId) add("unassigned", person(before, oldId));
        if (after || newId) add("assigned", person(after, newId));
        break;
      }
    }
  }
  return events;
}

// Keep only rendered events, never raw history containing previous description HTML.
const recent = new WeakMap<
  PlaneClient,
  Map<string, { updated: string; expires: number; events: IssueEvent[] }>
>();

export async function activity(
  { client, workspace }: Connection,
  project: string,
  key: string,
  updated: string,
  meta: HistoryContext,
) {
  let cache = recent.get(client);
  if (!cache) {
    cache = new Map();
    recent.set(client, cache);
  }
  const cached = cache.get(key);
  if (cached?.updated === updated && cached.expires > performance.now()) return cached.events;
  // Match Linear's history window. T3 handles comment pagination independently.
  const page = await client.workItems.activities.list(workspace, project, key, {
    order_by: "-created_at",
    per_page: 100,
    limit: 100,
  });
  const events = toEvents(
    page.results.filter((row) => row.project === project && (!row.issue || row.issue === key)),
    meta,
  );
  if (cache.size >= 100) cache.delete(cache.keys().next().value ?? "");
  cache.set(key, { updated, expires: performance.now() + 15_000, events });
  return events;
}
