import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
const { db } = await import("./db.ts");
const media = await import("./media.ts");

const MEDIA = { name: "default", label: "Media", input: "public/images", output: "/images" };
const files: Record<string, string> = {
  "src/content/blog/post.md": "---\ntitle: Post\ncover: /images/hero.png\n---\nSee ![x](/images/hero.png) and /images/hero.png.bak",
  "src/components/Hero.astro": '<img src="/images/hero.png" />',
  "src/content/blog/other.md": "---\ntitle: Other\n---\nhero.png is mentioned by name only",
};
// Blob texts come from the SQLite cache, so no GitHub calls are made.
for (const [path, text] of Object.entries(files)) db.prepare("INSERT INTO blob_cache (sha, text) VALUES (?, ?)").run(path, text);
const site = {
  owner: "o", repo: "r", branch: "main", octokit: null,
  tree: { entries: [...Object.keys(files).map((path) => ({ path, type: "blob", sha: path, size: 10 })), { path: "public/images/hero.png", type: "blob", sha: "img", size: 5 }] },
} as any;

test("references move with the file, in entries and source files", async () => {
  const changes = await media.rewriteReferences(site, MEDIA, "public/images/hero.png", "public/images/2024/hero.webp");
  const text = Object.fromEntries(changes.map((c) => [c.path, Buffer.from(c.content!, "base64").toString()]));
  assert.deepEqual(Object.keys(text).sort(), ["src/components/Hero.astro", "src/content/blog/post.md"]);
  assert.match(text["src/content/blog/post.md"], /cover: \/images\/2024\/hero\.webp\n/);
  assert.equal(text["src/components/Hero.astro"], '<img src="/images/2024/hero.webp" />');
});

test("relative references for src assets", async () => {
  const s = { ...site, tree: { entries: [{ path: "src/content/blog/a.md", type: "blob", sha: "rel", size: 10 }] } };
  db.prepare("INSERT INTO blob_cache (sha, text) VALUES (?, ?)").run("rel", "cover: ../../assets/a.png");
  const [change] = await media.rewriteReferences(s, { ...MEDIA, input: "src/assets" }, "src/assets/a.png", "src/assets/team/a.png");
  assert.equal(Buffer.from(change.content!, "base64").toString(), "cover: ../../assets/team/a.png");
});

test("free paths get a numeric suffix", () => {
  const taken = new Set(["d/a.png", "d/a-1.png"]);
  assert.equal(media.freePath((p) => taken.has(p), "d", "a.png"), "d/a-2.png");
  assert.equal(media.freePath((p) => taken.has(p), "d", "b.png"), "d/b.png");
});

test("details follow moves and deletes", () => {
  media.saveMeta("o", "r", "public/images/a.png", { title: "A", alt: "alt", caption: "", credit: "" });
  media.moveMeta("O", "R", "public/images/a.png", "public/images/x/a.png");
  const row = () => db.prepare("SELECT path, alt FROM media_meta").all();
  assert.deepEqual(row(), [{ path: "public/images/x/a.png", alt: "alt" }]);
  media.deleteMeta("o", "r", ["public/images/x/a.png"]);
  assert.deepEqual(row(), []);
});
