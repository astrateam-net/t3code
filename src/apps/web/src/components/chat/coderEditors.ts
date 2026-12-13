import type { EnvironmentId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { usePrimaryEnvironmentId } from "../../state/environments";

import { editorTargets, slugs } from "./coderEditorTargets";

const preference = Schema.NullOr(Schema.Literals(slugs));
type BrowserEditor = (typeof slugs)[number];

// Keep Coder destinations out of the server's EditorId and native editor preference.
export function useCoderEditors(environmentId: EnvironmentId, path: string | null, file = false) {
  const view = useOwnerWindow();
  const primary = usePrimaryEnvironmentId();
  const [stored, save] = useLocalStorage("astrateam:browser-editor", null, preference);
  const items = primary === environmentId ? editorTargets(view.location.origin, path, file) : [];
  const favorite = items.find((item) => item.slug === stored);
  function open(href: string) {
    view.open(href, "_blank", "noopener,noreferrer");
  }
  function select(slug: BrowserEditor | null) {
    if (items.length) save(slug);
  }
  return { items, favorite, open, select };
}
