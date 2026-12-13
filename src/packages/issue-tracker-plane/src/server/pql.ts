import type { Label, User } from "@makeplane/plane-node-sdk";
import type { IssueTrackerApi } from "@t3tools/source-control-core/server/IssueTracker";

import { toActor } from "./PlaneApi.ts";

type ListInput = Parameters<IssueTrackerApi["listIssues"]>[0];

interface ProjectContext {
  readonly identifier?: string | undefined;
  readonly members: readonly User[];
  readonly labels: readonly Label[];
}

const involvementField = { assigned: "assignee", authored: "createdBy", mentioned: "mention" };
const closedGroups = '("completed","cancelled")';

function quote(value: string) {
  return JSON.stringify(value);
}

function byId(field: "assignee" | "label", ids: string[]) {
  const [first] = ids;
  return ids.length === 1 && first !== undefined
    ? `${field} = ${quote(first)}`
    : `${field} IN (${ids.map(quote).join(",")})`;
}

function search(query: string, identifier: string | undefined) {
  // Plain text is always a literal. Only an explicit prefix opts into Plane syntax.
  if (/^pql:/i.test(query)) {
    const expression = query.slice(4).trim();
    return expression ? `(${expression})` : null;
  }

  const text = `text ~ ${quote(query)}`;
  const project = identifier?.trim().toUpperCase();
  if (!project) return text;

  // As in Linear and Jira, match OPS-12, #12 and 12 in the corresponding project.
  const upper = query.toUpperCase();
  const number = upper.startsWith(`${project}-`)
    ? upper.slice(project.length + 1)
    : upper.replace(/^#/, "");
  return /^[1-9]\d*$/.test(number) ? `(${text} OR id = ${quote(`${project}-${number}`)})` : text;
}

/**
 * The SDK path already selects the workspace and project. Return undefined for
 * an unfiltered request, null when this project cannot match a shared filter.
 */
export function buildPql(input: ListInput, context: ProjectContext): string | undefined | null {
  const clauses: string[] = [];
  if (input.state !== "all") {
    clauses.push(`stateGroup ${input.state === "closed" ? "IN" : "NOT IN"} ${closedGroups}`);
  }
  if (input.involvement !== "all") {
    clauses.push(`${involvementField[input.involvement]} = ${quote(input.viewer)}`);
  }

  if (input.assignee) {
    const selected = input.assignee.trim().toLowerCase();
    // Display names are not unique. The viewer clause above always uses the account ID.
    const ids = context.members.flatMap((member) =>
      member.id && toActor(member).login.toLowerCase() === selected ? [member.id] : [],
    );
    if (!ids.length) return null;
    clauses.push(byId("assignee", ids));
  }

  // T3 requires every selected label, so keep a separate clause per name.
  for (const label of input.labels ?? []) {
    const selected = label.trim().toLowerCase();
    const ids = context.labels.flatMap(({ id, name }) =>
      id && name.trim().toLowerCase() === selected ? [id] : [],
    );
    if (!ids.length) return null;
    clauses.push(byId("label", ids));
  }

  const query = input.query?.trim();
  if (query) {
    const condition = search(query, context.identifier);
    if (!condition) return null;
    clauses.push(condition);
  }
  return clauses.length ? clauses.join(" AND ") : undefined;
}
