import { describe, expect, it } from "@effect/vitest";
import { PlaneClient } from "@makeplane/plane-node-sdk";
import { IssueTrackerHost } from "@t3tools/source-control-core/server/IssueTrackerHost";
import * as Effect from "effect/Effect";
import { vi } from "vite-plus/test";

import { commentTotal, recordCommentCreated, recordCommentTotal } from "./counts.ts";
import { make } from "./driver.ts";

const site = "https://plane.example.org";
const credential = { fields: { baseUrl: site, workspace: "workspace" }, token: "test-only" };
const project = "2e480235-0407-4e16-97b8-498e3b4c4184";
const key = "41b29dbb-05bd-4eb6-84d8-c6895a2a3023";
const date = "2026-03-04T00:00:00.000Z";
const target = { scope: project, host: "plane", cwd: "/notes", key };
const list = { ...target, limit: 50, involvement: "all", state: "all", sort: "updated" } as const;

describe("Plane comment totals", () => {
  it("isolates accounts and expires observed counts even if comments are added locally", () => {
    const client = new PlaneClient({ baseUrl: site, apiKey: credential.token });
    const other = new PlaneClient({ baseUrl: site, apiKey: "other" });
    using clock = vi.spyOn(performance, "now").mockReturnValue(0);
    recordCommentCreated(client, key);
    expect(commentTotal(client, key)).toBeUndefined();
    recordCommentTotal(client, key, 0);
    expect(commentTotal(client, key)).toBe(0);
    expect(commentTotal(other, key)).toBeUndefined();
    clock.mockReturnValue(50_000);
    recordCommentCreated(client, key);
    expect(commentTotal(client, key)).toBe(1);
    clock.mockReturnValue(60_001);
    expect(commentTotal(client, key)).toBeUndefined();
    expect(commentTotal(client, key, -1)).toBeUndefined();
    expect(commentTotal(client, key, 4)).toBe(4);
  });

  it.effect("reuses the full comments page total without a request per list entry", () =>
    Effect.gen(function* () {
      const item = {
        id: key,
        project,
        name: "Example",
        sequence_id: 5,
        created_at: date,
        updated_at: date,
      };
      let reads = 0;
      using http = vi.spyOn(globalThis, "fetch").mockImplementation(async (request, options) => {
        const path = new URL(String(request)).pathname;
        if (path.endsWith("/users/me/")) return Response.json({ id: "buyer", display_name: "Ari" });
        if (path.endsWith(`/${project}/`)) return Response.json({ identifier: "OPS" });
        if (path.endsWith("/project-members/")) return Response.json([]);
        if (path.endsWith("/states/") || path.endsWith("/labels/"))
          return Response.json({ results: [] });
        if (path.endsWith(`/${key}/`)) return Response.json(item);
        if (path.endsWith("/comments/")) {
          if (options?.method === "POST") return Response.json({ id: "reply" });
          reads++;
          return Response.json({
            results: [],
            total_count: 52,
            next_page_results: true,
            next_cursor: "more",
          });
        }
        if (path.endsWith("/work-items/")) return Response.json({ results: [item] });
        return new Response(null, { status: 404 });
      });
      const api = yield* make.pipe(
        Effect.provideService(IssueTrackerHost, {
          credentials: { get: () => Effect.succeedSome(credential) },
        }),
      );
      expect((yield* api.listIssues(list)).items[0]?.commentCountKnown).toBe(false);
      expect(reads).toBe(0);
      expect(yield* api.getIssue(target)).toMatchObject({
        events: [],
        commentCount: 52,
        commentCountKnown: true,
      });
      expect((yield* api.listIssues(list)).items[0]).toMatchObject({
        commentCount: 52,
        commentCountKnown: true,
      });
      if (!api.comment) throw new Error("Missing comment capability");
      yield* api.comment({ ...target, body: "First reply" });
      yield* api.comment({ ...target, body: "Second reply" });
      expect((yield* api.listIssues(list)).items[0]?.commentCount).toBe(54);
      expect(reads).toBe(1);
      expect(http).toHaveBeenCalled();
    }),
  );
});
