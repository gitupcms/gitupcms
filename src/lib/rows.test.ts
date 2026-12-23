import assert from "node:assert/strict";
import { test } from "node:test";
import { toRow, withStaged, type RowSource } from "./rows.ts";

const posts: RowSource = { path: "src/content/posts", pattern: "**/*.md", primary: "title", fields: [{ name: "title", type: "string" }, { name: "date", type: "date" }] as RowSource["fields"] };
const old = toRow({ path: "src/content/posts/en/a.md", slug: "en/a.md", sha: "1", data: { title: "A", date: "2026-01-01", body: "Hi" }, error: null }, posts);

test("rows: an unpublished new file is listed first, one of another folder is not", () => {
  const rows = withStaged([old], { "src/content/posts/en/b.md": "---\ntitle: B\ndate: 2026-12-23\n---\n**Text**", "src/content/services/x.md": "---\ntitle: X\n---\n" }, posts);
  assert.deepEqual(rows.map((r) => [r.slug, r.title, r.staged]), [["en/b.md", "B", "new"], ["en/a.md", "A", undefined]]);
  assert.equal(rows[0].date?.slice(0, 10), "2026-12-23");
  assert.equal(rows[0].excerpt, "Text");
});

test("rows: an unpublished change shows its new title and keeps the file's sha", () => {
  const [row] = withStaged([old], { [old.path]: "---\ntitle: A2\n---\n" }, posts);
  assert.deepEqual([row.title, row.sha, row.staged], ["A2", "1", "changed"]);
});

test("rows: a broken unpublished file is listed with its error", () => {
  const [row] = withStaged([], { "src/content/posts/c.md": "---\ntitle: [\n---\n" }, posts);
  assert.equal(row.title, "c.md");
  assert.ok(row.error);
});
