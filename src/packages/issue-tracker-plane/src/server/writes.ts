import type { StandaloneIssueTrackerApi } from "@t3tools/source-control-core/server/IssueTracker";

import {
  type Connection,
  collect,
  failure,
  type Request,
  resolveKey,
  toActor,
  uuid,
} from "./PlaneApi.ts";
import { parseScope } from "./scopes.ts";

type Writes = Required<
  Pick<StandaloneIssueTrackerApi, "create" | "update" | "comment" | "setState" | "listCandidates">
>;

function projectFor(operation: string, scope: string) {
  const { projectId, moduleId } = parseScope(scope);
  if (moduleId) {
    throw failure(operation, "failed", "To change Plane issues, bind the project in Settings.");
  }
  return projectId;
}

// HTML is Plane's storage format. User and agent text is never trusted markup.
function paragraph(body: string) {
  const text = body.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `<p>${text.replace(/\r\n?|\n/g, "<br>")}</p>`;
}

async function currentIssue(
  connection: Connection,
  operation: string,
  input: { scope: string; key: string },
) {
  const project = projectFor(operation, input.scope);
  const key = await resolveKey(connection, input.scope, input.key);
  if (!uuid.test(key)) throw failure(operation, "not-found", "Invalid Plane issue ID.");
  const item = await connection.client.workItems.retrieve(connection.workspace, project, key);
  if (item.project !== project || item.id !== key || item.deleted_at) {
    throw failure(
      operation,
      "not-found",
      "This issue does not belong to the selected Plane project.",
    );
  }
  return item;
}

async function projectLabels({ client, workspace }: Connection, project: string) {
  const labels = await collect((params) => client.labels.list(workspace, project, params));
  return labels.filter(
    (label) =>
      !("deleted_at" in label && label.deleted_at) && (!label.project || label.project === project),
  );
}

function uniqueId(
  operation: string,
  kind: string,
  value: string,
  choices: ReadonlyArray<{ id?: string | undefined; names: ReadonlyArray<string | undefined> }>,
) {
  const query = value.trim().toLowerCase();
  const matches = choices.filter((choice) =>
    uuid.test(query)
      ? choice.id === query
      : choice.names.some((name) => name?.trim().toLowerCase() === query),
  );
  const id = matches[0]?.id;
  if (!query || matches.length !== 1 || !id || !uuid.test(id)) {
    throw failure(operation, "failed", `Select an unambiguous ${kind} in this Plane project.`);
  }
  return id;
}

// An omitted field preserves the current selection. An empty array explicitly clears it.
async function selections(
  connection: Connection,
  project: string,
  operation: "create" | "update",
  input: { labels?: readonly string[] | undefined; assignees?: readonly string[] | undefined },
) {
  const [labels, members] = await Promise.all([
    input.labels?.length ? projectLabels(connection, project) : [],
    input.assignees?.length
      ? connection.client.projects.getMembers(connection.workspace, project)
      : [],
  ]);
  const labelChoices = labels.map(({ id, name }) => ({ id, names: [name] }));
  const people = members.map((member) => ({
    id: member.id,
    names: [
      member.display_name,
      member.email,
      [member.first_name, member.last_name].filter(Boolean).join(" "),
    ],
  }));
  return {
    ...(input.labels === undefined
      ? {}
      : {
          labels: [
            ...new Set(
              input.labels.map((name) => uniqueId(operation, "label", name, labelChoices)),
            ),
          ],
        }),
    ...(input.assignees === undefined
      ? {}
      : {
          assignees: [
            ...new Set(
              input.assignees.map((name) => uniqueId(operation, "assignee", name, people)),
            ),
          ],
        }),
  };
}

export function makeWrites(request: Request): Writes {
  return {
    create: (input) =>
      request("create", async (connection) => {
        const { client, workspace, site } = connection;
        const project = projectFor("create", input.scope);
        const [info, fields] = await Promise.all([
          client.projects.retrieve(workspace, project),
          selections(connection, project, "create", input),
        ]);
        if (info.id !== project || !info.identifier) {
          throw failure("create", "not-found", "Cannot identify the selected Plane project.");
        }
        const item = await client.workItems.create(workspace, project, {
          name: input.title,
          ...(input.body ? { description_html: paragraph(input.body) } : {}),
          ...(fields.labels?.length ? { labels: fields.labels } : {}),
          ...(fields.assignees?.length ? { assignees: fields.assignees } : {}),
        });
        if (
          item.project !== project ||
          !uuid.test(item.id) ||
          !Number.isSafeInteger(item.sequence_id)
        ) {
          throw failure(
            "create",
            "failed",
            "Unexpected creation result. Check Plane before retrying.",
          );
        }
        return {
          key: item.id,
          displayKey: `${info.identifier}-${item.sequence_id}`,
          url: `${site}/${workspace}/projects/${project}/issues/${item.id}`,
        };
      }),

    update: (input) =>
      request("update", async (connection) => {
        const item = await currentIssue(connection, "update", input);
        // Stripped text cannot round-trip embedded files, mentions or formatting.
        if (
          input.body !== undefined &&
          /</.test((item.description_html ?? "").replace(/<\/?p>|<br\s*\/?>/gi, ""))
        ) {
          throw failure(
            "update",
            "failed",
            "Edit this rich description in Plane to preserve its formatting.",
          );
        }
        const fields = await selections(connection, item.project, "update", input);
        await connection.client.workItems.update(connection.workspace, item.project, item.id, {
          ...(input.title === undefined ? {} : { name: input.title }),
          ...(input.body === undefined ? {} : { description_html: paragraph(input.body) }),
          ...fields,
        });
      }),

    comment: (input) =>
      request("comment", async (connection) => {
        const item = await currentIssue(connection, "comment", input);
        await connection.client.workItems.comments.create(
          connection.workspace,
          item.project,
          item.id,
          {
            comment_html: paragraph(input.body),
            access: input.audience === "public" ? "EXTERNAL" : "INTERNAL",
          },
        );
      }),

    setState: (input) =>
      request("setState", async (connection) => {
        const { client, workspace } = connection;
        const item = await currentIssue(connection, "setState", input);
        const states = await collect((params) =>
          client.states.list(workspace, item.project, params),
        );
        const matches = states.filter(
          (state) =>
            !state.deleted_at &&
            (!state.project || state.project === item.project) &&
            state.name === input.state,
        );
        const state = matches[0]?.id;
        if (matches.length !== 1 || !state || !uuid.test(state)) {
          throw failure(
            "setState",
            "failed",
            "Choose a unique state from this Plane project's workflow.",
          );
        }
        if (item.state === state) return;
        await client.workItems.update(workspace, item.project, item.id, { state });
      }),

    listCandidates: (input) =>
      request("listCandidates", async (connection) => {
        const { client, workspace } = connection;
        const { projectId } = parseScope(input.scope);
        const [labels, members] = await Promise.all([
          projectLabels(connection, projectId),
          client.projects.getMembers(workspace, projectId),
        ]);
        const query = input.query?.trim().toLowerCase();
        return {
          labels: labels.flatMap(({ id, name, color, description }) =>
            id && uuid.test(id) && name.trim()
              ? [{ name, color: color ?? null, description: description ?? null }]
              : [],
          ),
          assignees: members.flatMap((member) => {
            if (!member.id || !uuid.test(member.id)) return [];
            const actor = toActor(member);
            if (
              query &&
              ![actor.login, actor.name, member.email].some((value) =>
                value?.toLowerCase().includes(query),
              )
            )
              return [];
            return [{ ...actor, id: member.id }];
          }),
          truncated: false,
        };
      }),
  };
}
