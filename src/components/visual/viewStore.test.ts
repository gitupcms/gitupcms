import { test } from "node:test";
import assert from "node:assert/strict";
import { setPersistentEngine } from "@nanostores/persistent";
import { editorKey, editorView } from "./viewStore.ts";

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
