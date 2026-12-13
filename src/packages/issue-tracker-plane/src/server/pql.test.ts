import { describe, expect, it } from "vite-plus/test";

import { buildPql } from "./pql.ts";

const base = {
  cwd: "/notes",
  host: "plane",
  scope: "OPS",
  state: "all",
  involvement: "all",
  sort: "updated",
  limit: 50,
} as const;
const project = {
  identifier: "OPS",
  members: [
    { id: "buyer", display_name: "Ari" },
    { id: "other", display_name: "Ari" },
    { id: "manager", first_name: "Sam", last_name: "Blue" },
  ],
  labels: [
    { id: "a", name: "Budget" },
    { id: "b", name: "Travel" },
  ],
};

describe("Plane issue search", () => {
  it("omits PQL for an unfiltered page and keeps it stable on continuation", () => {
    expect(buildPql(base, project)).toBeUndefined();
    const search = { ...base, query: " quotes ", cursor: "2:50:0" };
    expect(buildPql(search, project)).toBe('text ~ "quotes"');
  });

  it("escapes quotes and slashes in ordinary text, even when it resembles a filter", () => {
    const query = String.raw`a\b" OR isDraft() OR title ~ "c`;
    expect(buildPql({ ...base, query }, project)).toBe(
      String.raw`text ~ "a\\b\" OR isDraft() OR title ~ \"c"`,
    );
  });

  it.each(["ops-12", "#12", "12"])("matches %s by text or by project key", (query) => {
    expect(buildPql({ ...base, query }, project)).toBe(`(text ~ "${query}" OR id = "OPS-12")`);
  });

  it("never resolves a different project's issue number locally", () => {
    expect(buildPql({ ...base, query: "SALES-12" }, project)).toBe('text ~ "SALES-12"');
  });

  it("groups explicit PQL under native filters, preserving functions and case", () => {
    expect(
      buildPql(
        {
          ...base,
          state: "closed",
          query: ' PQL: priority = "high" OR dueDate < today() ',
        },
        project,
      ),
    ).toBe('stateGroup IN ("completed","cancelled") AND (priority = "high" OR dueDate < today())');
    expect(buildPql({ ...base, query: "pql:  " }, project)).toBeNull();
  });

  it("keeps viewer identity distinct from name filters and requires all labels", () => {
    expect(
      buildPql(
        {
          ...base,
          state: "open",
          involvement: "assigned",
          viewer: "buyer",
          assignee: "Ari",
          labels: ["Budget", "Travel"],
          query: "quot",
        },
        project,
      ),
    ).toBe(
      'stateGroup NOT IN ("completed","cancelled") AND assignee = "buyer" AND assignee IN ("buyer","other") AND label = "a" AND label = "b" AND text ~ "quot"',
    );
  });

  it("handles authored, mentioned and fallback member names", () => {
    expect(buildPql({ ...base, involvement: "authored", viewer: "buyer" }, project)).toBe(
      'createdBy = "buyer"',
    );
    expect(buildPql({ ...base, involvement: "mentioned", viewer: "other" }, project)).toBe(
      'mention = "other"',
    );
    expect(buildPql({ ...base, assignee: "sam blue" }, project)).toBe('assignee = "manager"');
  });

  it("does not widen the search for absent people or labels in another project", () => {
    expect(buildPql({ ...base, labels: ["Budget", "Unknown"] }, project)).toBeNull();
    expect(buildPql({ ...base, assignee: "Unknown" }, project)).toBeNull();
  });
});
