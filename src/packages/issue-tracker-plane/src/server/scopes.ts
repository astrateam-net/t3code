import type {
  ListWorkItemsParams,
  PaginatedResponse,
  PlaneClient,
  WorkItem,
} from "@makeplane/plane-node-sdk";
import type { IssueTrackerScope } from "@t3tools/contracts";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

// A binding survives both project and module renames. Never interpret a broken
// module key as a request for the entire project.
export function parseScope(scope: string): { projectId: string; moduleId?: string } {
  const [projectId, moduleId, extra] = scope.split("/");
  if (
    !projectId ||
    !uuid.test(projectId) ||
    extra !== undefined ||
    (moduleId !== undefined && !uuid.test(moduleId))
  ) {
    throw new Error("Invalid Plane project or module scope.");
  }
  return moduleId === undefined ? { projectId } : { projectId, moduleId };
}

async function* pages<T>(load: (params: ListWorkItemsParams) => Promise<PaginatedResponse<T>>) {
  const seen = new Set<string>();
  let cursor: string | undefined;
  while (true) {
    const page = await load({ per_page: 100, ...(cursor ? { cursor } : {}) });
    yield page.results;
    if (page.next_page_results === false || (!page.next_page_results && !page.next_cursor)) return;
    cursor = page.next_cursor;
    if (!cursor || seen.has(cursor)) throw new Error("Plane pagination did not advance.");
    seen.add(cursor);
  }
}

export async function discoverScopes(
  client: PlaneClient,
  workspace: string,
): Promise<IssueTrackerScope[]> {
  const scopes: IssueTrackerScope[] = [];
  for await (const projects of pages((params) => client.projects.list(workspace, params))) {
    for (const project of projects) {
      if (project.archived_at || project.deleted_at) continue;
      const { projectId } = parseScope(project.id);
      const name = project.identifier ? `${project.identifier} · ${project.name}` : project.name;
      scopes.push({ key: projectId, name });
    }
  }
  return scopes;
}

export async function listScopedWorkItems(
  client: PlaneClient,
  workspace: string,
  scope: string,
  params: ListWorkItemsParams,
): Promise<PaginatedResponse<WorkItem>> {
  const { projectId, moduleId } = parseScope(scope);
  return moduleId
    ? client.modules.listWorkItemsInModule(workspace, projectId, moduleId, params)
    : client.workItems.list(workspace, projectId, params);
}

// Individual issue and comment endpoints are project-wide. Check membership
// against the module endpoint before allowing a module-scoped read.
export async function assertInScope(
  client: PlaneClient,
  workspace: string,
  scope: string,
  itemId: string,
): Promise<void> {
  if (!parseScope(scope).moduleId) return;
  for await (const items of pages((params) =>
    listScopedWorkItems(client, workspace, scope, { ...params, fields: "id" }),
  )) {
    if (items.some((item) => item.id === itemId)) return;
  }
  throw new Error("The issue is outside this Plane module.");
}
