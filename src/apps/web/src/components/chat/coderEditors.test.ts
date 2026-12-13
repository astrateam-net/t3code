import { describe, expect, it } from "vite-plus/test";
import { editorTargets } from "./coderEditorTargets";

describe("Coder browser editor links", () => {
  const origin = "https://t3code--my-workspace--ceo.mrk.dev.example.com:8443";
  it.each([true, false])("preserves the proxy and exact path (file=%s)", (file) => {
    const path = "/home/user/work trees/a+b%#&?/тест:3";
    const targets = editorTargets(origin, path, file);
    expect(targets.map((target) => target.slug)).toEqual(["code-server", "vscode-web"]);
    for (const { href, slug } of targets) {
      const url = new URL(href);
      expect(url.origin).toBe(origin.replace("t3code", slug));
      expect([...url.searchParams]).toEqual([[file ? "file" : "folder", path]]);
      expect(url.hash).toBe("");
    }
  });
  it("keeps other origins and non-absolute paths unchanged", () => {
    for (const url of [
      "null",
      "t3code://app",
      "http://localhost:13773",
      "https://t3code.example.com",
    ]) {
      expect(editorTargets(url, "/work")).toEqual([]);
    }
    expect(editorTargets(origin, "../relative")).toEqual([]);
    expect(editorTargets(origin, null)).toEqual([]);
  });
});
