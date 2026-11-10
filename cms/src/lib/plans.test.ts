import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
const { db } = await import("./db.ts");
// A GitHub user from before plans existed.
db.exec("CREATE TABLE account (userId TEXT, providerId TEXT)");
db.exec("INSERT INTO account VALUES ('old', 'github')");
const { planId, planOf, setPlan, PLANS } = await import("./plans.ts");

test("plans are off unless PLANS=1", () => {
  delete process.env.PLANS;
  assert.equal(planOf("new"), PLANS.agency);
});

test("new workspaces start on Preview, older ones keep everything", () => {
  process.env.PLANS = "1";
  assert.equal(planId("new"), "preview");
  assert.equal(planOf("new").publish, false);
  assert.equal(planId("old"), "agency");
  setPlan("new", "solo");
  assert.equal(planOf("new").people, 1);
  assert.equal(planOf("new").publish, true);
});
