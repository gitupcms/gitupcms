import { test } from "node:test";
import assert from "node:assert/strict";
import { addPendingEdit, decodePayload, emptyPending, isEditableLeaf, joinFrontmatter, normalizePending, pendingCount, pendingKey, remainingMinutes, setPendingFile, splitFrontmatter, syncPendingBody, upsertPendingEdit } from "./state.ts";

const tokenOf = (payload: unknown) => `${Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")}.sig`;

test("decodePayload reads the unsigned payload and rejects bad tokens", () => {
  const payload = { u: "u1", o: "acme", r: "site", b: "main", origin: "https://site.test", exp: 2_000_000_000 };
  assert.deepEqual(decodePayload(tokenOf(payload)), payload);
  assert.equal(decodePayload(null), null);
  assert.equal(decodePayload(""), null);
  assert.equal(decodePayload("not-base64.not-a-json"), null);
  assert.equal(decodePayload(tokenOf({ ...payload, o: "" })), null);
  assert.equal(decodePayload(tokenOf({ ...payload, exp: "soon" })), null);
});

test("remainingMinutes rounds up and stops at zero", () => {
  const now = 1_700_000_000_000;
  const exp = now / 1000 + 57 * 60;
  assert.equal(remainingMinutes(exp, now), 57);
  assert.equal(remainingMinutes(exp - 30, now), 57);
  assert.equal(remainingMinutes(now / 1000 + 1, now), 1);
  assert.equal(remainingMinutes(now / 1000, now), 0);
  assert.equal(remainingMinutes(now / 1000 - 10, now), 0);
});

test("pending edits accumulate and files replace by path", () => {
  let p = emptyPending();
  assert.equal(pendingCount(p), 0);
  p = addPendingEdit(p, { page: "/", from: "Old", to: "New" });
  p = addPendingEdit(p, { page: "/about", from: "A", to: "B" });
  p = setPendingFile(p, { path: "src/pages/index.astro", sha: "abc", content: "one" });
  p = setPendingFile(p, { path: "src/pages/index.astro", sha: "abc", content: "two" });
  p = setPendingFile(p, { path: "src/content/site.json", sha: null, content: "{}" });
  assert.equal(p.edits.length, 2);
  assert.equal(p.files.length, 2);
  assert.equal(p.files.find((f) => f.path === "src/pages/index.astro")?.content, "two");
  assert.equal(pendingCount(p), 4);
  assert.equal(pendingKey("acme", "site", "main"), "gitupcms-edit-pending:acme/site/main");
});

test("normalizePending drops malformed entries", () => {
  assert.deepEqual(normalizePending(null), { files: [], edits: [] });
  assert.deepEqual(normalizePending({ files: [{ path: "a", sha: "s", content: "c" }, { path: 1 }], edits: [{ page: "/", from: "a", to: "b" }, {}] }), {
    files: [{ path: "a", sha: "s", content: "c" }],
    edits: [{ page: "/", from: "a", to: "b" }],
  });
});

test("frontmatter splits and joins byte-for-byte, CRLF included", () => {
  for (const content of [
    "---\ntitle: Hi\n---\n# Body\n\ntext",
    "---\r\ntitle: Hi\r\n---\r\n# Body\r\n\r\ntext",
    "---\n---\nbody",
  ]) {
    const { head, body } = splitFrontmatter(content);
    assert.ok(head);
    assert.equal(joinFrontmatter(head, body), content);
    assert.equal(body.startsWith("---"), false);
  }
  const crlf = splitFrontmatter("---\r\ntitle: Hi\r\n---\r\n# Body");
  assert.equal(crlf.head, "---\r\ntitle: Hi\r\n---\r\n");
  assert.equal(crlf.body, "# Body");
});

test("missing frontmatter stays whole and joins unchanged", () => {
  const content = "# Body\n\ntext";
  const { head, body } = splitFrontmatter(content);
  assert.equal(head, null);
  assert.equal(body, content);
  assert.equal(joinFrontmatter(head, body), content);
});

test("edits on the same element merge into one with the original from", () => {
  let p = emptyPending();
  p = upsertPendingEdit(p, { page: "/blog/x", from: "Old text", to: "First" });
  p = upsertPendingEdit(p, { page: "/blog/x", from: "Old text", to: "Second" });
  assert.deepEqual(p.edits, [{ page: "/blog/x", from: "Old text", to: "Second" }]);
  p = upsertPendingEdit(p, { page: "/blog/x", from: "Old text", to: "Old text" });
  assert.equal(p.edits.length, 0);
});

test("unchanged body is not added to pending; reverted body removes it", () => {
  const file = { path: "src/content/posts/en/a.md", sha: "abc", head: "---\n---\n", originalBody: "# Hi" };
  let p = emptyPending();
  p = syncPendingBody(p, { ...file, body: "# Hi" });
  assert.equal(p.files.length, 0);
  p = syncPendingBody(p, { ...file, body: "# Changed" });
  assert.deepEqual(p.files, [{ path: file.path, sha: "abc", content: "---\n---\n# Changed" }]);
  p = syncPendingBody(p, { ...file, body: "# Hi" });
  assert.equal(p.files.length, 0);
});

test("body keeps the original trailing whitespace and unchanged body stays out of pending", () => {
  const file = { path: "src/content/posts/en/a.md", sha: "abc", head: "---\n---\n", originalBody: "# Hi\n- metal\n" };
  let p = emptyPending();
  p = syncPendingBody(p, { ...file, body: "# Hi\n- metal" });
  assert.equal(p.files.length, 0);
  p = syncPendingBody(p, { ...file, body: "# Hi\n- metal\n\n" });
  assert.equal(p.files.length, 0);
  p = syncPendingBody(p, { ...file, body: "# Hi\n- steel" });
  assert.deepEqual(p.files, [{ path: file.path, sha: "abc", content: "---\n---\n# Hi\n- steel\n" }]);
});

test("editable leaf rule accepts text-only elements and rejects containers or code", () => {
  assert.equal(isEditableLeaf("p", ["text"]), true);
  assert.equal(isEditableLeaf("a", ["text", "br", "text"]), true);
  assert.equal(isEditableLeaf("div", ["text", "element"]), false);
  assert.equal(isEditableLeaf("pre", ["text"]), false);
  assert.equal(isEditableLeaf("p", []), false);
});
