import type { Element, Root } from "hast";
import rehypeParse from "rehype-parse";
import rehypeRemark from "rehype-remark";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import remarkStringify from "remark-stringify";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { type Connection, uuid } from "./PlaneApi.ts";

const read = unified()
  .use(rehypeParse, { fragment: true })
  .use(rehypeRemark)
  .use(remarkGfm)
  .use(remarkStringify);
const write = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, {
    handlers: { html: (_, node) => ({ type: "text", value: node.value }) },
  })
  .use(rehypeStringify);

// Never forward raw HTML, event attributes or active URL schemes to the other editor.
function cleanUrls(tree: Root, base?: string) {
  visit(tree, "element", (node) => {
    const key = node.tagName === "a" ? "href" : node.tagName === "img" ? "src" : null;
    if (!key) return;
    const value = node.properties[key];
    const url = typeof value === "string" && value ? URL.parse(value, base) : null;
    if (
      url &&
      !url.username &&
      !url.password &&
      (url.protocol === "https:" || (key === "href" && ["http:", "mailto:"].includes(url.protocol)))
    )
      node.properties[key] = url.href;
    else delete node.properties[key];
  });
}

export async function toMarkdown(
  html: string | undefined,
  plain: string | undefined,
  { client, workspace, site }: Connection,
) {
  if (!html) return plain ?? "";
  const tree = read.parse(html);
  // Plane serializes dividers as custom blocks and may wrap a hard break
  // in an otherwise empty mark. Neither maps to emphasis in Markdown.
  visit(tree, "element", (node) => {
    if (node.tagName === "div" && node.properties.dataType === "horizontalRule") {
      node.tagName = "hr";
      node.children = [];
    }
    if (node.tagName === "u") node.tagName = "span";
    if (["strong", "em", "b", "i"].includes(node.tagName)) {
      let child = node.children.length === 1 ? node.children[0] : undefined;
      while (child?.type === "element" && child.tagName === "span" && child.children.length === 1)
        child = child.children[0];
      if (child?.type === "element" && child.tagName === "br") node.tagName = "span";
    }
  });
  const images: Element[] = [];
  visit(tree, "element", (node) => {
    if (node.tagName === "image-component" || node.tagName === "img") images.push(node);
  });
  const assets = new Map<string, string | null>();
  for (const node of images) {
    node.tagName = "img";
    const src = node.properties.src;
    if (typeof src !== "string" || !uuid.test(src)) continue;
    // Only the SDK sees the API key. The browser receives a temporary asset URL.
    if (!assets.has(src)) {
      const asset = await client.workspace.getAsset(workspace, src).catch(() => null);
      assets.set(src, asset?.asset_url ?? null);
    }
    const url = assets.get(src);
    if (url) node.properties.src = url;
    else {
      node.tagName = "span";
      node.properties = {};
      node.children = [{ type: "text", value: "[Image unavailable in Plane]" }];
    }
  }
  cleanUrls(tree, site);
  return read.stringify(read.runSync(tree)).trim();
}

export function toPlaneHtml(markdown: string) {
  const tree = write.runSync(write.parse(markdown));
  cleanUrls(tree);
  return write.stringify(tree).trim() || "<p></p>";
}

// Preserve Plane-only content when editing via a Markdown client.
export function needsPlaneEditor(html: string) {
  const tree = read.parse(html);
  let unsupported = false;
  visit(tree, "element", (node) => {
    if (
      !/^(p|br|h[1-6]|ul|ol|li|strong|em|s|del|b|i|a|blockquote|pre|code|hr)$/.test(node.tagName) ||
      node.properties.style ||
      node.properties.dataType ||
      node.properties.dataMentionId
    )
      unsupported = true;
  });
  return unsupported;
}
