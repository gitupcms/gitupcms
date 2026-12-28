import { test } from "node:test";
import assert from "node:assert/strict";
import { setPersistentEngine } from "@nanostores/persistent";
import { chatToOpen, editorKey, editorPromptKey, editorView, hasEditorPrompt, initialView, stashEditorPrompt, takeEditorPrompt, viewSiteUrl } from "./viewStore.ts";

test("editor store keys are scoped per repo and branch", () => {
  assert.equal(editorKey("/api/o/r/main", "tab"), "gitupcms:editor:o/r/main:tab");
  assert.notEqual(editorKey("/api/o/r/main", "tab"), editorKey("/api/o/r/dev", "tab"));
});

test("editor store persists and restores values", () => {
  const storage: Record<string, string> = { "gitupcms:editor:o/r/saved:tab": "admin" };
  setPersistentEngine(storage as any, { addEventListener() {}, removeEventListener() {} } as any);
  const saved = editorView("/api/o/r/saved");
  assert.equal(saved.tab.get(), "admin");
  saved.path.set("/collection/site");
  assert.equal(storage["gitupcms:editor:o/r/saved:path"], "/collection/site");
  assert.equal(editorView("/api/o/r/saved").path.get(), "/collection/site");
});

test("initialView lets ?preview and ?view=preview override the saved tab", () => {
  assert.equal(initialView("admin", "?preview=1", true, "http://admin"), "preview");
  assert.equal(initialView("admin", "?view=preview", true, "http://admin"), "preview");
  assert.equal(initialView("code", "?view=preview", true, "http://admin"), "preview");
  assert.equal(initialView("admin", "", true, "http://admin"), "admin");
  assert.equal(initialView("code", "", true, "http://admin"), "code");
  assert.equal(initialView("admin", "", false, "http://admin"), "preview");
});

test("editor prompt helper is scoped, read once and removed", () => {
  const data: Record<string, string> = {};
  const storage = {
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
  };
  assert.equal(editorPromptKey("/api/o/r/main"), "gitupcms-editor-prompt:/api/o/r/main");
  assert.equal(takeEditorPrompt("/api/o/r/main", storage), null);
  stashEditorPrompt("/api/o/r/main", "Fix contrast", storage);
  stashEditorPrompt("/api/o/r/dev", "Other prompt", storage);
  assert.equal(takeEditorPrompt("/api/o/r/main", storage), "Fix contrast");
  assert.equal(takeEditorPrompt("/api/o/r/main", storage), null);
  assert.equal(takeEditorPrompt("/api/o/r/dev", storage), "Other prompt");
  assert.deepEqual(data, {});
});

test("a reload opens the last chat; a handed-over prompt gets its own", () => {
  const chats = [{ id: "a" }, { id: "b" }, { id: "s" }];
  const staged = (c: { id: string }) => c.id === "s";
  const none = () => false;
  assert.equal(chatToOpen(chats, "b", staged, false)?.id, "b");
  assert.equal(chatToOpen(chats, "new-and-empty", staged, false), null);
  assert.equal(chatToOpen(chats, "", staged, false)?.id, "s");
  assert.equal(chatToOpen(chats, "", none, false)?.id, "a");
  assert.equal(chatToOpen(chats, "b", staged, true)?.id, "s");
  assert.equal(chatToOpen(chats, "b", none, true), null);
  assert.equal(chatToOpen([], "", none, false), null);
});

test("hasEditorPrompt leaves the prompt in place", () => {
  const map = new Map<string, string>();
  const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
  assert.equal(hasEditorPrompt("/api/o/r/main", storage), false);
  stashEditorPrompt("/api/o/r/main", "Fix", storage);
  assert.equal(hasEditorPrompt("/api/o/r/main", storage), true);
  assert.equal(takeEditorPrompt("/api/o/r/main", storage), "Fix");
});

test("viewSiteUrl opens the page through the CMS", () => {
  assert.equal(viewSiteUrl("/api/o/r/main", "/blog/a b/?x=1"), "/o/r/main/view?path=%2Fblog%2Fa%20b%2F%3Fx%3D1");
});
