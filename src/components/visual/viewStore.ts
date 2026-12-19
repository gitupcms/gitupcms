import { persistentAtom } from "@nanostores/persistent";
import type { WritableAtom } from "nanostores";

export type EditorField = "tab" | "admin" | "path" | "device";

export function editorKey(api: string, field: EditorField) {
  return `gitupcms:editor:${api.replace(/^\/api\//, "")}:${field}`;
}

const cache = new Map<string, WritableAtom<string>>();

export function editorField(api: string, field: EditorField): WritableAtom<string> {
  const key = editorKey(api, field);
  let store = cache.get(key);
  if (!store) {
    store = persistentAtom<string>(key, "", { listen: false });
    cache.set(key, store);
  }
  return store;
}

export function editorView(api: string) {
  return {
    tab: editorField(api, "tab"),
    admin: editorField(api, "admin"),
    path: editorField(api, "path"),
    device: editorField(api, "device"),
  };
}
