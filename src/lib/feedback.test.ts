import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
const fb = await import("./feedback.ts");

const pin = { path: "/", selector: "h1", snippet: "Hi", html: "<h1>", note: "Change it", role: "viewer" };

test("feedback: a pin is the author's by user id, not by name; old pins fall back to the name", () => {
  const id = fb.addPin("Acme", "Site", { ...pin, author: "Ana", authorId: "u1" });
  const p = fb.pin("Acme", "Site", id)!;
  assert.equal(fb.isAuthor(p, { id: "u1", name: "Someone else" }), true);
  assert.equal(fb.isAuthor(p, { id: "u2", name: "Ana" }), false);
  assert.equal(fb.isAuthor({ author: "Ana", authorId: null }, { id: "u2", name: "Ana" }), true);
});

test("feedback: owner and repo match whatever their case", () => {
  const id = fb.addPin("Acme", "Site", { ...pin, author: "Ana", authorId: "u1" });
  assert.ok(fb.pin("acme", "SITE", id));
  assert.ok(fb.listPins("ACME", "site").some((p) => p.id === id));
  assert.equal(fb.setPinStatus("acme", "site", id, "done", "Ana"), true);
  assert.equal(fb.deletePin("aCME", "sITE", id), true);
});
