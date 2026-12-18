import assert from "node:assert/strict";
import { test } from "node:test";
import { entryLocales } from "./entrylocale.ts";

const blobs = (...paths: string[]) => paths.map((path) => ({ path, type: "blob" as const }));
const site = ["src/content/site/tr.json", "src/content/site/ar.json"];

test("a collection whose files sit in locale folders offers the locales", () => {
  assert.deepEqual(entryLocales(blobs(...site, "src/content/services/tr/a.md", "src/content/services/ar/a.md"), "src/content/services"), ["tr", "ar"]);
});

test("an empty collection follows the other collections", () => {
  assert.deepEqual(entryLocales(blobs(...site, "src/content/services/tr/a.md"), "src/content/locations"), ["tr", "ar"]);
});

test("a flat or single-language site offers none", () => {
  assert.deepEqual(entryLocales(blobs(...site, "src/content/posts/a.md"), "src/content/posts"), []);
  assert.deepEqual(entryLocales(blobs("src/content/services/a.md"), "src/content/services"), []);
});
