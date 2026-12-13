import { describe, expect, it } from "@effect/vitest";
import { IssueTrackerHost } from "@t3tools/source-control-core/server/IssueTrackerHost";
import * as Effect from "effect/Effect";
import { vi } from "vite-plus/test";

import * as PlaneApi from "./PlaneApi.ts";
import { makeWrites } from "./writes.ts";

const site = "https://plane.example.org";
const scope = "2e480235-0407-4e16-97b8-498e3b4c4184";
const key = "41b29dbb-05bd-4eb6-84d8-c6895a2a3023";
const member = "528d1c5d-6348-4e6d-b912-1b3341dd630f";
const bot = "528d1c5d-6348-4e6d-b912-1b3341dd630b";
const label = "528d1c5d-6348-4e6d-b912-1b3341dd630e";
const state = "528d1c5d-6348-4e6d-b912-1b3341dd630d";
const target = { scope, host: "plane", cwd: "/notes", key };
const item = { id: key, project: scope, sequence_id: 42 };
const projectPath = `/api/v1/workspaces/business/projects/${scope}/`;
const items = `${projectPath}work-items/`;
const detail = `${items + key}/`;
const writes = PlaneApi.make.pipe(
  Effect.provideService(IssueTrackerHost, {
    credentials: {
      get: () =>
        Effect.succeedSome({
          fields: { baseUrl: site, workspace: "business" },
          token: "test-only",
        }),
    },
  }),
  Effect.map(makeWrites),
);

function stubPlane(current: object = item) {
  const calls: unknown[] = [];
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (request, options) => {
    const { pathname, origin } = new URL(String(request));
    expect(origin).toBe(site);
    expect(options?.redirect).toBe("error");
    if (options?.method !== "GET") {
      calls.push([options?.method, pathname, JSON.parse(String(options?.body))]);
      return Response.json(item);
    }
    switch (pathname) {
      case projectPath:
        return Response.json({ id: scope, identifier: "OPS" });
      case "/api/v1/workspaces/business/work-items/OPS-42/":
      case detail:
        return Response.json(current);
      case `${projectPath}states/`:
        return Response.json({ results: [{ name: "Review", id: state }] });
      case `${projectPath}labels/`:
        return Response.json({ results: [{ name: "Budget", id: label }] });
      case `${projectPath}project-members/`:
        return Response.json([
          { id: bot, display_name: "Integration", is_bot: true, is_active: true },
          { id: "528d1c5d-6348-4e6d-b912-1b3341dd630a", display_name: "Former", is_active: false },
          {
            id: member,
            display_name: "Ari",
            avatar_url: "/api/assets/avatar",
            is_bot: false,
            first_name: "Ari",
            last_name: "Lee",
          },
          { id: "528d1c5d-6348-4e6d-b912-1b3341dd630c", display_name: "Ari" },
        ]);
      default:
        return new Response(null, { status: 404 });
    }
  });
  return { calls, fetch, [Symbol.dispose]: () => fetch.mockRestore() };
}

describe("Plane writes", () => {
  it.effect("excludes bots and inactive users from the picker and assignment writes", () =>
    Effect.gen(function* () {
      using server = stubPlane();
      const api = yield* writes;
      const candidates = yield* api.listCandidates({ ...target, query: "" });
      expect(candidates.assignees.map((person) => person.login)).toEqual(["Ari", "Ari"]);
      expect(candidates.assignees[0]?.avatarUrl).toBe(`${site}/api/assets/avatar`);
      yield* Effect.flip(api.update({ ...target, assignees: [bot] }));
      yield* Effect.flip(
        api.create({ ...target, title: "Test", labels: [], body: "", assignees: ["Integration"] }),
      );
      expect(server.calls).toEqual([]);
    }),
  );

  it.effect("creates with project candidates and returns a stable link", () =>
    Effect.gen(function* () {
      using server = stubPlane();
      const api = yield* writes;
      const candidates = yield* api.listCandidates({ ...target, query: "lee" });
      expect(candidates.assignees.map((person) => person.id)).toEqual([member]);
      expect(candidates.labels.map((entry) => entry.name)).toEqual(["Budget"]);
      const result = yield* api.create({
        ...target,
        title: "Check quotes",
        body: "<x> & y\r\nnext",
        labels: ["Budget"],
        assignees: [member, "Ari Lee"],
      });
      expect(result).toEqual({
        key,
        displayKey: "OPS-42",
        url: `${site}/business/projects/${scope}/issues/${key}`,
      });
      expect(server.calls).toEqual([
        [
          "POST",
          items,
          {
            name: "Check quotes",
            description_html: "<p>&#x3C;x> &#x26; y\r\nnext</p>",
            labels: [label],
            assignees: [member],
          },
        ],
      ]);
    }),
  );

  it.effect("patches only the requested fields and validates workflow names", () =>
    Effect.gen(function* () {
      using server = stubPlane();
      const api = yield* writes;
      yield* api.update({ ...target, key: "OPS-42", labels: [], assignees: [] });
      yield* api.update({ ...target, title: "Review", body: "" });
      yield* api.setState({ ...target, state: "Review" });
      yield* Effect.flip(api.setState({ ...target, state }));
      expect(server.calls).toEqual([
        ["PATCH", detail, { labels: [], assignees: [] }],
        ["PATCH", detail, { name: "Review", description_html: "<p></p>" }],
        ["PATCH", detail, { state }],
      ]);
    }),
  );

  it.effect("keeps project comments private even with a stale public audience", () =>
    Effect.gen(function* () {
      using server = stubPlane();
      const api = yield* writes;
      yield* api.comment({ ...target, body: "<private>" });
      yield* api.comment({ ...target, body: "Ready", audience: "public" });
      expect(server.calls).toEqual([
        ["POST", `${detail}comments/`, { comment_html: "&#x3C;private>", access: "INTERNAL" }],
        ["POST", `${detail}comments/`, { comment_html: "<p>Ready</p>", access: "INTERNAL" }],
      ]);
    }),
  );

  it.effect("refuses ambiguous people, unknown labels and lossy edits without writing", () =>
    Effect.gen(function* () {
      using server = stubPlane({
        ...item,
        description_html: "<p><mention-component>Keep</mention-component></p>",
        state,
      });
      const api = yield* writes;
      yield* Effect.flip(api.update({ ...target, assignees: ["Ari"] }));
      yield* Effect.flip(api.update({ ...target, labels: [member] }));
      yield* Effect.flip(api.update({ ...target, body: "Keep" }));
      yield* api.setState({ ...target, state: "Review" });
      expect(server.calls).toEqual([]);
    }),
  );

  it.effect("rejects a module binding before contacting Plane and checks the item's project", () =>
    Effect.gen(function* () {
      using server = stubPlane({ ...item, project: member });
      const api = yield* writes;
      yield* Effect.flip(api.comment({ ...target, scope: `${scope}/${member}`, body: "No" }));
      expect(server.fetch).not.toHaveBeenCalled();
      yield* Effect.flip(api.comment({ ...target, body: "No" }));
      expect(server.calls).toEqual([]);
    }),
  );
});
