import { describe, expect, it } from "@effect/vitest";
import { IssueTrackerHost } from "@t3tools/source-control-core/server/IssueTrackerHost";
import * as Effect from "effect/Effect";
import { vi } from "vite-plus/test";

import { make } from "./driver.ts";

const site = "https://plane.example.org";
const credential = { fields: { baseUrl: site, workspace: "business" }, token: "test-only" };
const project = "2e480235-0407-4e16-97b8-498e3b4c4184";
const moduleId = "528d1c5d-6348-4e6d-b912-1b3341dd630f";
const key = "41b29dbb-05bd-4eb6-84d8-c6895a2a3023";
const scope = `${project}/${moduleId}`;
const target = { scope, host: "plane", cwd: "/notes", key };
const date = "2026-03-04T00:00:00.000Z";
const item = {
  id: key,
  project,
  sequence_id: 42,
  name: "Review quotations",
  created_at: date,
  updated_at: date,
  created_by: "buyer",
  assignees: ["buyer"],
  labels: ["label"],
  state: "review",
  description_stripped: "Check both quotes.",
};
const tracker = make.pipe(
  Effect.provideService(IssueTrackerHost, {
    credentials: { get: () => Effect.succeedSome(credential) },
  }),
);
const page = (results: unknown[]) => ({
  results,
  next_page_results: false,
  total_count: results.length,
});

describe("Plane issue tracker", () => {
  it.effect(
    "discovers a workspace and reads the same issue by module and project without a checkout",
    () =>
      Effect.gen(function* () {
        const paths: string[] = [];
        using http = vi.spyOn(globalThis, "fetch").mockImplementation(async (request, options) => {
          const url = new URL(String(request));
          expect(url.origin).toBe(site);
          expect(options?.redirect).toBe("error");
          expect(new Headers(options?.headers).get("x-api-key")).toBe(credential.token);
          const path = url.pathname;
          paths.push(path + url.search);
          if (path.endsWith("/work-items/OPS-42/")) return Response.json(item);
          if (path.endsWith("/work-items/OTHER-42/"))
            return Response.json({ ...item, project: moduleId });
          if (path.endsWith("/users/me/"))
            return Response.json({ id: "buyer", display_name: "Ari" });
          if (path.endsWith("/projects/"))
            return Response.json(page([{ id: project, name: "Operations", identifier: "OPS" }]));
          if (path.endsWith("/modules/"))
            return Response.json(page([{ id: moduleId, name: "Procurement" }]));
          if (path.endsWith(`/${project}/`)) return Response.json({ identifier: "OPS" });
          if (path.endsWith("/states/"))
            return Response.json(page([{ id: "review", name: "In review", group: "started" }]));
          if (path.endsWith("/labels/"))
            return Response.json(page([{ id: "label", name: "Budget" }]));
          if (path.endsWith("/project-members/"))
            return Response.json([
              { id: "buyer", display_name: "Ari", avatar_url: "/api/assets/avatar" },
              { id: "other", display_name: "Ari" },
            ]);
          if (path.endsWith(`/assets/${moduleId}/`))
            return Response.json({
              asset_id: moduleId,
              asset_url: "https://assets.example.org/pic.png",
            });
          if (path.endsWith("/activities/")) {
            expect(url.searchParams.get("order_by")).toBe("-created_at");
            return Response.json(
              page([
                {
                  id: "change",
                  project,
                  issue: key,
                  actor: "buyer",
                  created_at: date,
                  verb: "updated",
                  field: "state",
                  old_value: "Todo",
                  new_value: "In review",
                  new_identifier: "review",
                },
              ]),
            );
          }
          if (path.endsWith("/comments/"))
            return Response.json(
              page([
                {
                  id: "reply",
                  access: "INTERNAL",
                  actor: "buyer",
                  created_at: date,
                  comment_html: "<p><strong>Ready</strong></p>",
                },
              ]),
            );
          if (path.endsWith(`/${key}/`))
            return Response.json({
              ...item,
              description_html: `<h2>Quotes</h2><ul><li><a href="/bid">Review</a><strong><span><br></span></strong>Next</li></ul><div data-type="horizontalRule"><div></div></div><p><code>?</code></p><image-component src="${moduleId}"></image-component>`,
              assignees: [{ id: "guest", display_name: "Guest buyer" }, { id: "buyer" }],
              labels: [{ id: "label", name: "Budget" }],
              state: { id: "review" },
            });
          if (path.endsWith("/module-issues/") || path.endsWith("/work-items/"))
            return Response.json({
              ...page(url.searchParams.get("pql")?.includes('= "other"') ? [] : [item]),
              next_page_results: true,
              next_cursor: "cursor2",
            });
          return new Response(null, { status: 404 });
        });
        const api = yield* tracker;
        const probe = yield* api.probeCredential(credential);
        expect(probe.scopes.map((s) => s.key)).toEqual([project]);
        const input = {
          ...target,
          limit: 10,
          sort: "updated",
          involvement: "assigned",
          viewer: "buyer",
          state: "open",
          query: "quot",
          labels: ["Budget"],
          cursor: "cursor1",
        } as const;
        const byModule = yield* api.listIssues(input);
        const byProject = yield* api.listIssues({ ...input, scope: project });
        expect(byModule.items).toEqual(byProject.items);
        for (const path of paths.filter((p) => p.includes("cursor=cursor1"))) {
          const pql = new URL(path, site).searchParams.get("pql");
          expect(pql).toContain('assignee = "buyer"');
          expect(pql).toContain('text ~ "quot"');
          expect(pql).toContain('label = "label"');
        }
        expect(byModule.items[0]).toMatchObject({
          key,
          displayKey: "OPS-42",
          state: { name: "In review" },
          author: { login: "Ari" },
          assignees: [{ login: "Ari" }],
        });
        expect(
          paths.some(
            (path) =>
              path.includes(`/modules/${moduleId}/module-issues/`) &&
              path.includes("cursor=cursor1"),
          ),
        ).toBe(true);
        for (const involvement of ["assigned", "authored"] as const) {
          const other = yield* api.listIssues({ ...input, involvement, viewer: "other" });
          expect(other.items).toEqual([]);
          const mine = yield* api.listIssues({ ...input, involvement, assignee: "Ari" });
          expect(mine.items).toHaveLength(1);
        }
        expect(byModule.nextCursor).toBe("cursor2");
        const detail = yield* api.getIssue(target);
        expect(api.capabilities.internalComments).not.toBe(true);
        expect(api.capabilities.events).toBe(true);
        expect(detail.events).toMatchObject([
          { actor: { login: "Ari" }, kind: "state-changed", detail: "In review" },
        ]);
        expect(detail.commentAudiences).not.toBe(true);
        expect(detail.comments[0]?.internal).not.toBe(true);
        expect(detail.comments[0]?.author?.avatarUrl).toBe(`${site}/api/assets/avatar`);
        expect(detail).toMatchObject({
          body: expect.stringContaining("## Quotes"),
          viewer: "Ari",
          assignees: [{ login: "Guest buyer" }, { login: "Ari" }],
          labels: [{ name: "Budget" }],
          state: { name: "In review" },
          comments: [{ body: "**Ready**", author: { login: "Ari" } }],
          viewerPermissions: { edit: false, comment: false },
        });
        expect(detail.body).toContain("[Review](https://plane.example.org/bid)");
        expect(detail.body).toContain("***");
        expect(detail.body).toContain("`?`");
        expect(detail.body).not.toContain("&#xA;");
        expect(detail.body).toContain("![](https://assets.example.org/pic.png)");
        expect(api.parseIssueUrl(new URL(detail.url))).toEqual({
          host: "plane",
          workspace: probe.workspace,
          scope: project,
          key,
        });
        const human = yield* api.getIssue({ ...target, scope: project, key: "ops-42" });
        expect(human.key).toBe(key);
        const before = paths.length;
        yield* api.getIssue({ ...target, scope: project, key: "OPS-42" });
        const repeated = paths.slice(before).filter((path) => !path.includes("/assets/"));
        expect(repeated).toHaveLength(2);
        expect(repeated.every((path) => path.includes(`/work-items/${key}/`))).toBe(true);
        const mismatch = yield* Effect.flip(
          api.getIssue({ ...target, scope: project, key: "OTHER-42" }),
        );
        expect(mismatch.reason).toBe("not-found");
        expect(http).toHaveBeenCalled();
      }),
  );
  it.effect("refuses unsafe origins and malformed IDs before sending the credential", () =>
    Effect.gen(function* () {
      using http = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected request"));
      const api = yield* tracker;
      for (const baseUrl of [
        "http://plane.example.org",
        "https://user@plane.example.org",
        "https://plane.example.org/path",
      ]) {
        yield* Effect.flip(
          api.probeCredential({ ...credential, fields: { ...credential.fields, baseUrl } }),
        );
      }
      yield* Effect.flip(api.getIssue({ ...target, key: "../outside" }));
      expect(http).not.toHaveBeenCalled();
    }),
  );
  it.effect("keeps denied API payloads and keys out of reported errors", () =>
    Effect.gen(function* () {
      using http = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(Response.json({ detail: credential.token }, { status: 401 }));
      const api = yield* tracker;
      const error = yield* Effect.flip(api.probeCredential(credential));
      expect(error.reason).toBe("unauthenticated");
      expect(JSON.stringify(error)).not.toContain(credential.token);
      expect(http).toHaveBeenCalledTimes(1);
    }),
  );
});
