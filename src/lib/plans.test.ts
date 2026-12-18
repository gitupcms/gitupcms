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
  assert.equal(planId("old"), "agency");
  setPlan("new", "solo");
  assert.equal(planOf("new").people, 1);
  assert.equal(planOf("new").publish, true);
});

test("a new workspace gets a 7-day trial: every feature, one site; then Preview, which keeps the plugins", () => {
  process.env.PLANS = "1";
  const trial = planOf("fresh");
  assert.equal(trial.publish, true);
  assert.equal(trial.clients, true);
  assert.equal(trial.sites, 1);
  db.prepare("UPDATE workspace_trial SET started_at = unixepoch() - 8 * 86400 WHERE workspace_id = 'fresh'").run();
  assert.equal(planOf("fresh").publish, false);
  assert.equal(planOf("fresh").plugins, true);
  assert.equal(planOf("old").sites, Infinity); // an older workspace has no trial
  assert.equal(PLANS.preview.plugins, true);
});
