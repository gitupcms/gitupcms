import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeStagedFiles, publishInput, publishMessage } from "./publish.ts";
import { layerStagedFiles } from "../components/visual/staged.ts";

test("publish: several files merge for one commit", () => {
  const { files: merged } = mergeStagedFiles([
    { path: "src/pages/index.astro", content: "hello", edits: [] },
    { path: "src/components/Hero.astro", content: "hero", edits: [] },
  ]);
  assert.deepEqual([...merged.keys()], ["src/pages/index.astro", "src/components/Hero.astro"]);
  assert.equal(merged.get("src/components/Hero.astro")?.content, "hero");
});

test("publish: two staged changes on the same file layer in order", () => {
  const { files: merged } = mergeStagedFiles([
    { path: "src/pages/index.astro", content: "A2\nB", edits: [{ search: "A", replace: "A2" }] },
    { path: "src/pages/index.astro", content: "A2\nB2", edits: [{ search: "B", replace: "B2" }] },
  ]);
  assert.equal(merged.get("src/pages/index.astro")?.content, "A2\nB2");
});

test("publish: a change that no longer fits is left out whole; the rest is published and the preview agrees", () => {
  const files = [
    { path: "a.astro", sha: "1", content: "import x\n<img alt>", edits: [{ search: "<img>", replace: "<img alt>" }] },
    { path: "a.astro", sha: "1", content: "import I\nimport x\n<Image>", edits: [{ search: "import x", replace: "import I\nimport x" }, { search: "<img>", replace: "<Image>" }] },
    { path: "b.astro", sha: "1", content: "b", edits: [] },
  ];
  const { files: merged, skipped } = mergeStagedFiles(files);
  assert.equal(merged.get("a.astro")?.content, "import x\n<img alt>");
  assert.equal(merged.get("b.astro")?.content, "b");
  assert.deepEqual(skipped, ["a.astro"]);
  assert.equal(layerStagedFiles([files], () => "")["a.astro"], "import x\n<img alt>");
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
