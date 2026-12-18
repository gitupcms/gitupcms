import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
const { db } = await import("./db.ts");
const ws = await import("./workspaces.ts");

// Minimal Better Auth tables.
db.exec(`CREATE TABLE user (id TEXT PRIMARY KEY, name TEXT, email TEXT, image TEXT, githubUsername TEXT);
  CREATE TABLE account (id TEXT, userId TEXT, providerId TEXT, accessToken TEXT);
  INSERT INTO user VALUES ('owner', 'Owner', 'o@x.com', NULL, 'octo'), ('ed', 'Ed', 'Ed@x.com', NULL, NULL);
  INSERT INTO account VALUES ('a1', 'owner', 'github', 'gho_owner');`);

test("members reach only scoped websites with the owner's token", () => {
  ws.addSite("owner", "octo", "blog");
  ws.addSite("owner", "octo", "shop");
  assert.equal(ws.memberAccess("ed", "octo", "blog"), null);

  const scoped = ws.getInvite(ws.createInvite("owner", "owner", "viewer", ["octo/blog"], 7))!;
  ws.acceptInvite(scoped, "ed");
  assert.deepEqual(ws.memberAccess("ed", "OCTO", "Blog"), { workspaceId: "owner", role: "viewer", token: "gho_owner" });
  assert.equal(ws.memberAccess("ed", "octo", "shop"), null);
  assert.deepEqual(ws.memberSites("ed").map((s) => s.repo), ["blog"]);

  // A newer invite replaces the role and scope.
  ws.acceptInvite(ws.getInvite(ws.createInvite("owner", "owner", "editor", null, 7))!, "ed");
  assert.equal(ws.memberAccess("ed", "octo", "shop")?.role, "editor");
  assert.equal(ws.managedWorkspaces("ed").length, 0);
  assert.equal(ws.managedWorkspaces("owner")[0].name, "octo's Workspace");

  ws.removeMember("owner", "ed");
  assert.equal(ws.memberAccess("ed", "octo", "blog"), null);
});

test("invite links expire and gate email codes", () => {
  const token = ws.createInvite("owner", "owner", "editor", null, 1);
  assert.ok(ws.canReceiveCode("new@x.com", token));
  assert.ok(!ws.canReceiveCode("new@x.com", null));
  db.prepare("UPDATE invite SET expires_at = 0 WHERE token = ?").run(token);
  assert.equal(ws.getInvite(token), null);
  assert.ok(!ws.canReceiveCode("new@x.com", token));

  ws.acceptInvite(ws.getInvite(ws.createInvite("owner", "owner", "admin", null, 1))!, "ed");
  assert.ok(ws.canReceiveCode("ed@x.com", null));
  assert.equal(ws.managedWorkspaces("ed")[0].id, "owner");
  ws.deleteWorkspace("owner");
  assert.ok(!ws.canReceiveCode("ed@x.com", null));
  assert.equal(ws.listSites("owner").length, 0);
});
