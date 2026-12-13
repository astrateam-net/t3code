import type { State, User, WorkItemBase } from "@makeplane/plane-node-sdk";
import type { IssueActor, IssueState } from "@t3tools/contracts";
import type {
  StandaloneIssueTrackerApi,
  TrackerIssueSummary,
} from "@t3tools/source-control-core/server/IssueTracker";
import * as DateTime from "effect/DateTime";
import { activity } from "./activity.ts";
import { commentTotal, recordCommentTotal } from "./counts.ts";
import { toMarkdown } from "./markdown.ts";
import {
  account,
  type Connection,
  collect,
  failure,
  kind,
  next,
  type Request,
  resolveKey,
  toActor,
  uuid,
} from "./PlaneApi.ts";
import { buildPql } from "./pql.ts";
import { assertInScope, discoverScopes, listScopedWorkItems, parseScope } from "./scopes.ts";
import { makeWrites } from "./writes.ts";

const slug = /^[a-zA-Z0-9_-]+$/;
function parseIssueUrl(url: URL) {
  const [, workspace, projects, scope, issues, key, ...rest] = url.pathname.split("/");
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !workspace ||
    !slug.test(workspace) ||
    projects !== "projects" ||
    !scope ||
    !uuid.test(scope) ||
    (issues !== "issues" && issues !== "work-items") ||
    !key ||
    !uuid.test(key) ||
    rest.some(Boolean)
  )
    return null;
  return { host: "plane", workspace: `${url.host}/${workspace}`, scope, key };
}

function state(value: State): IssueState {
  return value.group === "completed" || value.group === "cancelled"
    ? { category: "closed", name: value.name, closeReason: value.group }
    : { category: "open", name: value.name };
}

async function metadata({ client, workspace, site }: Connection, project: string) {
  const [info, members, states, labels] = await Promise.all([
    client.projects.retrieve(workspace, project),
    client.projects.getMembers(workspace, project),
    collect((params) => client.states.list(workspace, project, params)),
    collect((params) => client.labels.list(workspace, project, params)),
  ]);
  const byId = new Map(members.map((member) => [member.id, member]));
  // Plane may expand a user in detail responses even when the list uses IDs.
  const actor = (user: string | User) => {
    if (typeof user === "string") return toActor(byId.get(user), site);
    const member = user.id ? byId.get(user.id) : undefined;
    return toActor(member ? { ...member, ...user } : user, site);
  };
  const refId = (value: string | { id: string }) => (typeof value === "string" ? value : value.id);
  function summary(item: WorkItemBase): TrackerIssueSummary {
    if (!uuid.test(item.id) || item.project !== project) throw new Error("Invalid Plane item");
    const count = commentTotal(
      client,
      item.id,
      "comment_count" in item ? item.comment_count : undefined,
    );
    const current = states.find((s) => item.state && s.id === refId(item.state));
    const labelIds = new Set(item.labels?.map(refId));
    return {
      key: item.id,
      displayKey: `${info.identifier || info.name}-${item.sequence_id}`,
      url: `${site}/${workspace}/projects/${project}/issues/${item.id}`,
      title: item.name,
      author: item.created_by ? actor(item.created_by) : null,
      createdAt: DateTime.formatIso(DateTime.makeUnsafe(item.created_at)),
      updatedAt: DateTime.formatIso(DateTime.makeUnsafe(item.updated_at)),
      closedAt: item.completed_at
        ? DateTime.formatIso(DateTime.makeUnsafe(item.completed_at))
        : null,
      state: current
        ? state(current)
        : item.completed_at
          ? { category: "closed", name: "Completed" }
          : { category: "open", name: "Open" },
      labels: labels
        .filter((label) => labelIds.has(label.id))
        .map((label) => ({ name: label.name, color: label.color ?? null })),
      assignees: (item.assignees ?? []).map(actor),
      commentCount: count ?? 0,
      commentCountKnown: count !== undefined,
    };
  }
  return {
    actor,
    summary,
    identifier: info.identifier,
    members,
    labels,
    workflow: states,
    states: states.map(state),
  };
}

async function comments(
  connection: Connection,
  project: string,
  key: string,
  actor: (id: string) => IssueActor,
  cursor?: string,
) {
  const { client, workspace } = connection;
  const params = { limit: 50, per_page: 50, order_by: "-created_at", cursor };
  const page = await client.workItems.comments.list(workspace, project, key, params);
  recordCommentTotal(client, key, page.total_count);
  return {
    comments: (
      await Promise.all(
        page.results.map(async (c) => {
          const id = c.actor || c.created_by;
          return !c.created_at || c.deleted_at
            ? []
            : [
                {
                  id: c.id,
                  author: id ? actor(id) : null,
                  body: await toMarkdown(c.comment_html, c.comment_stripped, connection),
                  createdAt: DateTime.formatIso(DateTime.makeUnsafe(c.created_at)),
                  url: null,
                },
              ];
        }),
      )
    )
      .flat()
      .reverse(),
    nextCursor: next(page, cursor),
    total: page.total_count,
  };
}

export function make(request: Request): StandaloneIssueTrackerApi {
  const api: StandaloneIssueTrackerApi = {
    ...makeWrites(request),
    kind,
    parseIssueUrl,
    standalone: {
      tracker: kind,
      displayName: "Plane",
      host: "plane",
      scopeNoun: "project",
      credential: {
        label: "API key",
        helpUrl: null,
        fields: [
          { key: "baseUrl", label: "Plane API origin", placeholder: "https://plane.example.com" },
          { key: "workspace", label: "Workspace slug", placeholder: "my-team" },
        ],
      },
    },
    capabilities: {
      create: true,
      edit: true,
      comment: true,
      labels: true,
      assignees: true,
      reactions: false,
      templates: false,
      linkedPullRequests: false,
      events: true,
      search: true,
    },
    probeCredential: (credential) =>
      request(
        "connect",
        async ({ client, workspace, site }) => {
          const user = await client.users.me();
          return {
            account: toActor(user).login,
            workspace: `${new URL(site).host}/${workspace}`,
            scopes: await discoverScopes(client, workspace),
          };
        },
        credential,
      ),
    getViewer: () => request("getViewer", async ({ client }) => account(await client.users.me())),
    listIssues: (input) =>
      request("listIssues", async (connection) => {
        const { client, workspace } = connection;
        const { projectId } = parseScope(input.scope);
        const meta = await metadata(connection, projectId);
        const pql = buildPql(input, meta);
        if (pql === null) return { items: [], nextCursor: null };
        const page = await listScopedWorkItems(client, workspace, input.scope, {
          per_page: Math.min(input.limit, 100),
          order_by: input.sort === "created" ? "-created_at" : "-updated_at",
          ...(pql ? { pql } : {}),
          ...(input.cursor ? { cursor: input.cursor } : {}),
        });
        const items = page.results.map(meta.summary);
        return { items, nextCursor: next(page, input.cursor) };
      }),
    getIssue: (input) =>
      request("getIssue", async (connection) => {
        const { client, workspace } = connection;
        const { projectId } = parseScope(input.scope);
        const key = await resolveKey(connection, input.scope, input.key);
        await assertInScope(client, workspace, input.scope, key);
        const [meta, item, viewer] = await Promise.all([
          metadata(connection, projectId),
          client.workItems.retrieve(workspace, projectId, key),
          client.users.me(),
        ]);
        if (item.id !== key) throw failure("getIssue", "not-found", "Plane issue not found.");
        const summary = meta.summary(item);
        const writable = !parseScope(input.scope).moduleId;
        // An unavailable activity feed must not hide the issue or its comments.
        const [page, events] = await Promise.all([
          comments(connection, projectId, key, meta.actor).catch(() => null),
          activity(connection, projectId, key, summary.updatedAt, meta).catch(() => []),
        ]);
        return {
          ...summary,
          body: await toMarkdown(item.description_html, item.description_stripped, connection),
          viewer: toActor(viewer).login,
          viewerPermissions: {
            edit: writable,
            setState: writable,
            labels: writable,
            assignees: writable,
            comment: writable,
          },
          states: meta.states,
          comments: page?.comments ?? [],
          commentsCursor: page?.nextCursor ?? null,
          commentCount: page?.total ?? summary.commentCount,
          commentCountKnown: page?.total != null || summary.commentCountKnown === true,
          commentsUnavailable: page === null,
          events,
          linkedPullRequests: [],
        };
      }),
    getComments: (input) =>
      request("getComments", async (connection) => {
        const { client, workspace } = connection;
        const { projectId } = parseScope(input.scope);
        const key = await resolveKey(connection, input.scope, input.key);
        await assertInScope(client, workspace, input.scope, key);
        const meta = await metadata(connection, projectId);
        const page = await comments(connection, projectId, key, meta.actor, input.cursor);
        return { comments: page.comments, nextCursor: page.nextCursor };
      }),
  };
  return api;
}
