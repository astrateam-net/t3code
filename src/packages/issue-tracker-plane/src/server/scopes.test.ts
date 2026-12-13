import type { PlaneClient } from "@makeplane/plane-node-sdk";
import { describe, expect, it, vi } from "vite-plus/test";

import { assertInScope, discoverScopes, listScopedWorkItems, parseScope } from "./scopes.ts";

const ops = "5345bee1-2be2-4c8f-845b-f42e5d72a425";
const procurement = "9ee8c417-c1ab-4419-9201-442dd832e041";
const product = "4f0e052f-c213-46c1-943e-7060936281c1";
const scope = `${ops}/${procurement}`;

function plane() {
  const api = {
    projects: { list: vi.fn() },
    modules: { list: vi.fn(), listWorkItemsInModule: vi.fn() },
    workItems: { list: vi.fn() },
  };
  return { ...api, client: api as unknown as PlaneClient };
}

describe("Plane project and module bindings", () => {
  it("offers only projects, without enumerating every module", async () => {
    const { client, projects, modules } = plane();
    projects.list
      .mockResolvedValueOnce({
        results: [{ id: ops, name: "Operations", identifier: "OPS" }],
        next_cursor: "projects2",
      })
      .mockResolvedValueOnce({ results: [{ id: product, name: "Product", total_modules: 0 }] });
    expect(await discoverScopes(client, "acme")).toEqual([
      { key: ops, name: "OPS · Operations" },
      { key: product, name: "Product" },
    ]);
    expect(modules.list).not.toHaveBeenCalled();
    expect(projects.list).toHaveBeenLastCalledWith("acme", { per_page: 100, cursor: "projects2" });
  });

  it("uses the dedicated module endpoint and never falls back to all project issues", async () => {
    const { client, modules, workItems } = plane();
    const params = { per_page: 12, cursor: "next", order_by: "-updated_at" };
    modules.listWorkItemsInModule.mockRejectedValue(new Error("Missing module"));
    await expect(listScopedWorkItems(client, "acme", scope, params)).rejects.toThrow(
      "Missing module",
    );
    expect(modules.listWorkItemsInModule).toHaveBeenCalledWith("acme", ops, procurement, params);
    expect(workItems.list).not.toHaveBeenCalled();
    await listScopedWorkItems(client, "acme", product, params);
    expect(workItems.list).toHaveBeenCalledWith("acme", product, params);
  });

  it("checks module membership on subsequent pages before detail and comment access", async () => {
    const { client, modules } = plane();
    modules.listWorkItemsInModule
      .mockResolvedValueOnce({ results: [{ id: "a" }], next_cursor: "next" })
      .mockResolvedValueOnce({ results: [{ id: "b" }], next_page_results: false })
      .mockResolvedValueOnce({ results: [{ id: "a" }], next_page_results: false });
    await assertInScope(client, "acme", scope, "b");
    expect(modules.listWorkItemsInModule).toHaveBeenCalledTimes(2);
    await expect(assertInScope(client, "acme", scope, "c")).rejects.toThrow("outside");
  });

  it("rejects malformed or partial module keys and stalled pagination", async () => {
    for (const bad of ["", `${ops}/`, `${ops}/..`, `${scope}/other`]) {
      expect(() => parseScope(bad)).toThrow("Invalid");
    }
    const { client, projects } = plane();
    projects.list.mockResolvedValue({ results: [], next_cursor: "stuck" });
    await expect(discoverScopes(client, "acme")).rejects.toThrow("did not advance");
    expect(projects.list).toHaveBeenCalledTimes(2);
  });
});
