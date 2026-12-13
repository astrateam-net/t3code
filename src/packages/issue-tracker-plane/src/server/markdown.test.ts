import { expect, it } from "@effect/vitest";
import { needsPlaneEditor, toPlaneHtml } from "./markdown.ts";

it("converts Markdown emphasis, lists and links to Plane HTML", () => {
  const html = toPlaneHtml("## Review\n\n- **Check** [quotes](https://example.org/bid)");
  expect(html).toContain("<h2>Review</h2>");
  expect(html).toContain(
    '<li><strong>Check</strong> <a href="https://example.org/bid">quotes</a></li>',
  );
  expect(needsPlaneEditor(html)).toBe(false);
});

it("keeps raw HTML inert and strips active links", () => {
  const html = toPlaneHtml("[link](javascript:alert)\n\n<script>alert(1)</script>");
  expect(html).not.toContain("javascript:");
  expect(html).not.toContain("<script>");
});

it("allows Plane paragraphs with editor metadata but preserves native assets", () => {
  expect(
    needsPlaneEditor(
      '<p class="editor-paragraph-block" data-spacing-group="body" data-id="x">Body</p>',
    ),
  ).toBe(false);
  expect(needsPlaneEditor('<image-component src="asset"></image-component>')).toBe(true);
});
