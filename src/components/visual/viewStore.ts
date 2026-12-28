import { persistentAtom } from "@nanostores/persistent";
import type { WritableAtom } from "nanostores";

export type EditorField = "tab" | "admin" | "path" | "device" | "chat";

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
    chat: editorField(api, "chat"),
  };
}

export type EditorView = "preview" | "code" | "admin";

/** Which view opens: ?preview=1 and ?view=preview force Preview over the saved tab. */
export function initialView(savedTab: string, search: string, studio?: boolean, adminUrl?: string): EditorView {
  const params = new URLSearchParams(search);
  if (params.has("preview") || params.get("view") === "preview") return "preview";
  if (savedTab === "code") return "code";
  if (savedTab === "admin" && studio && adminUrl) return "admin";
  return "preview";
}

/**
 * The chat a page load opens: the one that was open last (null: that was a new, still empty one). A prompt handed over
 * from another screen gets a chat of its own, next to staged changes if there are any.
 */
export function chatToOpen<T extends { id: string }>(chats: T[], saved: string, isStaged: (chat: T) => boolean, handedOver: boolean): T | null {
  if (handedOver) return chats.find(isStaged) ?? null;
  if (saved) return chats.find((c) => c.id === saved) ?? null;
  return chats.find(isStaged) ?? chats[0] ?? null;
}

/** The CMS's "View site" for one page: it signs the browser in on the site, so the edit bar shows there. */
export const viewSiteUrl = (api: string, path: string) => `${api.replace(/^\/api/, "")}/view?path=${encodeURIComponent(path)}`;

export function editorPromptKey(api: string) {
  return `gitupcms-editor-prompt:${api}`;
}

type PromptStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const promptStorage = () => (typeof sessionStorage === "undefined" ? null : sessionStorage);

/** Hands a prompt from another CMS screen to the AI Editor, once. */
export function stashEditorPrompt(api: string, prompt: string, storage: PromptStorage | null = promptStorage()) {
  storage?.setItem(editorPromptKey(api), prompt);
}

/** Gives a prompt to the AI Editor: to the one this screen is open in (the Admin tab's frame), else it opens the editor with it. */
export function openInEditor(api: string, prompt: string) {
  const editor = `${api.replace(/^\/api/, "")}/editor`;
  const path = (p: string) => decodeURIComponent(p).replace(/\/$/, "");
  try {
    if (window.parent !== window && path(window.parent.location.pathname) === path(editor)) return window.parent.postMessage({ gitupcms: "prompt", text: prompt }, location.origin);
  } catch {} // framed by another site: its address can't be read
  stashEditorPrompt(api, prompt);
  location.assign(`${editor}?view=preview`);
}

/** A prompt is waiting for the AI Editor; it stays there. */
export const hasEditorPrompt = (api: string, storage: PromptStorage | null = promptStorage()) => storage?.getItem(editorPromptKey(api)) != null;

/** Reads and removes the prompt; a second call returns null. */
export function takeEditorPrompt(api: string, storage: PromptStorage | null = promptStorage()): string | null {
  if (!storage) return null;
  const key = editorPromptKey(api);
  const value = storage.getItem(key);
  if (value !== null) storage.removeItem(key);
  return value;
}
