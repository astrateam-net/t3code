import { describe, expect, it } from "@effect/vitest";
import type { WorkItemActivity } from "@makeplane/plane-node-sdk";
import { toEvents } from "./activity.ts";

const meta = {
  actor: (id: string) => ({ login: id === "member" ? "Ari" : "Kim", name: null, avatarUrl: null }),
  workflow: [
    { id: "todo", name: "Todo", group: "unstarted" },
    { id: "doing", name: "In Progress", group: "started" },
    { id: "done", name: "Done", group: "completed" },
    { id: "cancel", name: "Canceled", group: "cancelled" },
  ],
} as const;
function row(id: string, fields: Partial<WorkItemActivity>): WorkItemActivity {
  return {
    id,
    actor: "member",
    project: "project",
    workspace: "work",
    created_at: "2026-03-04T10:00:00+02:00",
    verb: "updated",
    field: "state",
    ...fields,
  };
}

describe("Plane activity", () => {
  it("uses the workflow groups for transitions, completion, reopening and cancellation", () => {
    const events = toEvents(
      [
        row("1", { old_identifier: "todo", new_identifier: "doing", new_value: "In Progress" }),
        row("2", { old_identifier: "doing", new_identifier: "done", new_value: "Done" }),
        row("3", { old_value: "Done", new_value: "Todo" }),
        row("4", { old_identifier: "todo", new_identifier: "cancel" }),
      ],
      meta,
    );
    expect(events.map((e) => [e.kind, e.detail])).toEqual([
      ["state-changed", "In Progress"],
      ["closed", "Done"],
      ["reopened", "Todo"],
      ["closed", "Canceled"],
    ]);
    expect(events[0]).toMatchObject({
      actor: { login: "Ari" },
      createdAt: "2026-03-04T08:00:00.000Z",
    });
  });
  it("keeps historical titles, labels and people and splits a replacement into stable events", () => {
    const events = toEvents(
      [
        row("1", { field: "name", old_value: "Draft", new_value: "Proposal" }),
        row("2", { field: "labels", old_value: "", new_value: "Final" }),
        row("3", { field: "labels", old_value: "Final", new_value: "" }),
        row("4", { field: "assignees", old_value: "Taylor", new_identifier: "member" }),
      ],
      meta,
    );
    expect(events.map((e) => [e.kind, e.detail])).toEqual([
      ["renamed", "Proposal"],
      ["labeled", "Final"],
      ["unlabeled", "Final"],
      ["unassigned", "Taylor"],
      ["assigned", "Ari"],
    ]);
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
  });
  it("ignores deleted, duplicate, malformed and unsupported events without exposing raw HTML", () => {
    const valid = row("1", { new_value: "Review" });
    expect(
      toEvents(
        [
          valid,
          valid,
          row("2", { field: "description", new_value: "<p>secret</p>" }),
          row("3", { deleted_at: "yesterday", new_value: "Done" }),
          row("4", { created_at: "invalid", new_value: "Done" }),
          row("5", { verb: "created" }),
          row("6", { old_value: "Todo", new_value: "Todo" }),
        ],
        meta,
      ),
    ).toHaveLength(1);
  });
});
