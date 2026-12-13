export const slugs = ["code-server", "vscode-web"] as const;
export function editorTargets(origin: string, path: string | null, file = false) {
  if (!path?.startsWith("/") || !/^https?:\/\/t3code--[^.]+--[^.]+\./i.test(origin)) return [];
  return slugs.map((slug) => {
    const url = new URL("/", origin);
    url.hostname = url.hostname.replace(/^t3code--/, `${slug}--`);
    url.searchParams.set(file ? "file" : "folder", path);
    return { slug, href: url.href, label: slug === "code-server" ? "code-server" : "VS Code Web" };
  });
}
