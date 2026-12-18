import { strict as assert } from "node:assert";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { blobHash, planUpdate, templateVersion, trackedFiles, type Manifest } from "./templateupdate.ts";

test("blobHash is git's blob sha", () => {
  assert.equal(blobHash(""), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
  assert.equal(blobHash("hello\n"), "ce013625030ba8dba906f756967f9e9ca394464a");
});

test("planUpdate updates untouched files, adds new ones, skips edited ones, removes dropped ones and never touches content or media", () => {
  const manifest: Manifest = {
    template: "t",
    version: "v1",
    files: { "src/a.astro": "a1", "src/b.astro": "b1", "src/old.astro": "o1", "src/old-edited.astro": "e1", "src/same.astro": "s1", "src/deleted.astro": "d1" },
  };
  const repoFiles = new Map([
    ["src/a.astro", "a1"], // untouched
    ["src/b.astro", "b-edited"], // edited by the client
    ["src/old.astro", "o1"],
    ["src/old-edited.astro", "e-edited"],
    ["src/same.astro", "s1"],
    ["src/clash.astro", "c-site"],
    ["src/content/blog/post.md", "p-site"],
    ["public/logo.png", "l-site"],
  ]);
  const newFiles = new Map([
    ["src/a.astro", { hash: "a2" }],
    ["src/b.astro", { hash: "b2" }],
    ["src/same.astro", { hash: "s1" }],
    ["src/deleted.astro", { hash: "d2" }],
    ["src/new.astro", { hash: "n1" }],
    ["src/clash.astro", { hash: "c-template" }],
    ["src/content/blog/post.md", { hash: "p2" }],
    ["src/content/blog/new.md", { hash: "p3" }],
    ["public/logo.png", { hash: "l2" }],
  ]);
  assert.deepEqual(planUpdate({ manifest, repoFiles, newFiles }), {
    update: ["src/a.astro"],
    add: ["src/new.astro"],
    skipped: [
      { path: "src/b.astro", reason: "edited in the site" },
      { path: "src/deleted.astro", reason: "deleted in the site" },
      { path: "src/clash.astro", reason: "already in the site" },
      { path: "src/old-edited.astro", reason: "removed from the template, edited in the site" },
    ],
    remove: ["src/old.astro"],
  });
});

test("pages moved to translated section folders: old file removed, new one and src/content/paths.json added", () => {
  const manifest: Manifest = { template: "t", version: "v1", files: { "src/pages/[...locale]/services/[slug].astro": "s1", "src/pages/[...locale]/about.astro": "a1" } };
  const repoFiles = new Map([
    ["src/pages/[...locale]/services/[slug].astro", "s1"],
    ["src/pages/[...locale]/about.astro", "a-edited"],
    ["src/content/page-settings.json", "p"],
  ]);
  const newFiles = new Map([
    ["src/pages/[...locale]/[services]/[slug].astro", { hash: "s1" }],
    ["src/pages/[...locale]/[about].astro", { hash: "a1" }],
    ["src/content/paths.json", { hash: "j1" }],
    ["src/content/page-settings.json", { hash: "p2" }],
  ]);
  assert.deepEqual(planUpdate({ manifest, repoFiles, newFiles }), {
    update: [],
    add: ["src/pages/[...locale]/[services]/[slug].astro", "src/pages/[...locale]/[about].astro", "src/content/paths.json"],
    skipped: [{ path: "src/pages/[...locale]/about.astro", reason: "removed from the template, edited in the site" }],
    remove: ["src/pages/[...locale]/services/[slug].astro"],
  });
  assert.deepEqual(trackedFiles([["src/content/paths.json", "j1"]]), { "src/content/paths.json": "j1" });
});

test("the manifest tracks no content, media or itself", () => {
  assert.deepEqual(
    trackedFiles([
      ["src/pages/index.astro", "x"],
      ["src/content/settings/site.json", "y"],
      ["public/a.png", "z"],
      [".gitupcms/template.json", "m"],
      ["astro.config.mjs", "c"],
    ]),
    { "astro.config.mjs": "c", "src/pages/index.astro": "x" },
  );
});

test("templateVersion changes with a file and ignores skipped folders", () => {
  const dir = mkdtempSync(join(tmpdir(), "templateupdate-test-"));
  try {
    writeFileSync(join(dir, "a.txt"), "a");
    const v1 = templateVersion(dir);
    mkdirSync(join(dir, "node_modules"));
    writeFileSync(join(dir, "node_modules", "x.js"), "x");
    assert.equal(templateVersion(dir), v1);
    writeFileSync(join(dir, "a.txt"), "b");
    assert.notEqual(templateVersion(dir), v1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("planUpdate keeps the site's comments key: the component may be added, never replaced", () => {
  const path = "src/components/GitupcmsComments.astro";
  const manifest: Manifest = { template: "t", version: "v1", files: { [path]: "keyed" } };
  assert.deepEqual(planUpdate({ manifest, repoFiles: new Map([[path, "keyed"]]), newFiles: new Map([[path, { hash: "placeholder" }]]) }), { update: [], add: [], skipped: [], remove: [] });
  assert.deepEqual(planUpdate({ manifest: { ...manifest, files: {} }, repoFiles: new Map(), newFiles: new Map([[path, { hash: "placeholder" }]]) }).add, [path]);
});
