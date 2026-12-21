import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeStagedFiles, publishInput, publishMessage } from "./publish.ts";
import { layerStagedFiles } from "../components/visual/staged.ts";

test("publish: several files merge for one commit", () => {
  const merged = mergeStagedFiles([
    { path: "src/pages/index.astro", content: "hello", edits: [] },
    { path: "src/components/Hero.astro", content: "hero", edits: [] },
  ]);
  assert.deepEqual([...merged.keys()], ["src/pages/index.astro", "src/components/Hero.astro"]);
  assert.equal(merged.get("src/components/Hero.astro")?.content, "hero");
});

test("publish: two staged changes on the same file layer in order", () => {
  const merged = mergeStagedFiles([
    { path: "src/pages/index.astro", content: "A2\nB", edits: [{ search: "A", replace: "A2" }] },
    { path: "src/pages/index.astro", content: "A2\nB2", edits: [{ search: "B", replace: "B2" }] },
  ]);
  assert.equal(merged.get("src/pages/index.astro")?.content, "A2\nB2");
});

test("publish: later edit whose search is missing fails instead of overwriting", () => {
  assert.throws(() =>
    mergeStagedFiles([
      { path: "src/pages/index.astro", content: "A", edits: [] },
      { path: "src/pages/index.astro", content: "A", edits: [{ search: "missing", replace: "x" }] },
    ]),
  );
});

test("publish: client preview layering keeps both changes", () => {
  const out = layerStagedFiles(
    [
      [{ path: "a.astro", sha: "1", content: "two", edits: [{ search: "one", replace: "two" }] }],
      [{ path: "a.astro", sha: "1", content: "three", edits: [{ search: "two", replace: "three" }] }],
    ],
    () => "",
  );
  assert.equal(out["a.astro"], "three");
});

test("publish: message format single and multiple", () => {
  assert.equal(publishMessage("Add a hero", 1), "Add a hero (via Gitupcms)");
  assert.equal(publishMessage("ignored", 3), "Update site (3 changes) (via Gitupcms)");
  assert.equal(publishMessage("", 1), "Visual edit (via Gitupcms)");
});

test("publish: empty file and edit lists are rejected", () => {
  assert.throws(() => publishInput([], []), /visual\.err\.nothingSave/);
  assert.throws(() => publishInput(undefined, undefined), /visual\.err\.nothingSave/);
  assert.doesNotThrow(() => publishInput([{ path: "a" }], []));
  assert.doesNotThrow(() => publishInput([], [{ from: "a", to: "b" }]));
});
