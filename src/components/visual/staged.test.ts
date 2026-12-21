import assert from "node:assert/strict";
import { test } from "node:test";
import { layerStagedFiles } from "./staged.ts";

const renderBinary = (path: string, content: string) => `data:image/png;base64,${content}`;

test("staged: a proposal's file content enters overrides", () => {
  const out = layerStagedFiles(
    [[{ path: "src/content/site/tr.json", sha: "1", content: '{"cta":"Hemen randevu alın"}', edits: [{ search: "randevu alın", replace: "Hemen randevu alın" }] }]],
    renderBinary,
  );
  assert.equal(out["src/content/site/tr.json"], '{"cta":"Hemen randevu alın"}');
});

test("staged: two staged changes on the same file layer in order", () => {
  const out = layerStagedFiles(
    [
      [{ path: "src/content/site/tr.json", sha: "1", content: '{"a":"A2","b":"B"}', edits: [{ search: "A", replace: "A2" }] }],
      [{ path: "src/content/site/tr.json", sha: "1", content: '{"a":"A2","b":"B2"}', edits: [{ search: "B", replace: "B2" }] }],
    ],
    renderBinary,
  );
  assert.equal(out["src/content/site/tr.json"], '{"a":"A2","b":"B2"}');
});

test("staged: pending edits layer on a staged base, including whitespace-flexible edits", () => {
  const out = layerStagedFiles(
    [
      [{ path: "site.json", sha: "1", content: "ONE two\nthree", edits: [{ search: "one", replace: "ONE" }] }],
      [{ path: "site.json", sha: "1", content: "ONE  two\nthree!", edits: [{ search: "two three", replace: "two three!" }] }],
    ],
    renderBinary,
  );
  assert.equal(out["site.json"], "ONE two three!");
});

test("staged: an edit that no longer matches keeps the proposal's own content", () => {
  const out = layerStagedFiles(
    [
      [{ path: "a.txt", sha: "1", content: "base v1", edits: [{ search: "base", replace: "base v1" }] }],
      [{ path: "a.txt", sha: "1", content: "base v2", edits: [{ search: "base v1", replace: "base v2" }] }],
    ],
    renderBinary,
  );
  assert.equal(out["a.txt"], "base v2");
});

test("staged: binary files render through the data-URL callback", () => {
  const out = layerStagedFiles([[{ path: "public/x.png", sha: null, content: "AAA", edits: [], binary: true }]], renderBinary);
  assert.equal(out["public/x.png"], "data:image/png;base64,AAA");
});
