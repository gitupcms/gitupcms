import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
process.env.BETTER_AUTH_SECRET = "test-secret";
const { db } = await import("./db.ts");
const i = await import("./integrations.ts");

const r2 = { provider: "r2", name: "Marketing R2", key: "marketing-r2", accountId: "a".repeat(32), accessKeyId: "AKIA1234", secretAccessKey: "s3cr3t" };

test("credentials are stored encrypted and read back", () => {
  assert.ok(i.addIntegration("w1", i.parseIntegration(r2)));
  assert.ok(!i.addIntegration("w1", i.parseIntegration(r2)), "duplicate key");
  const row = db.prepare("SELECT secret FROM integration").get() as { secret: string };
  assert.ok(!row.secret.includes("s3cr3t"));
  assert.deepEqual(i.integrationCredentials("w1", "marketing-r2"), { accessKeyId: "AKIA1234", secretAccessKey: "s3cr3t" });
  const [listed] = i.listIntegrations("w1");
  assert.equal(listed.accessKeyHint, "1234");
  assert.equal(i.endpointOf(listed), `https://${"a".repeat(32)}.r2.cloudflarestorage.com`);
  assert.equal(i.endpointOf({ provider: "s3", accountId: null, region: "eu-west-1", endpoint: null }), "https://s3.eu-west-1.amazonaws.com");
  // Tamper the data's first char: the last char may only hold base64 padding bits.
  const [iv, tag, data] = row.secret.split(".");
  assert.throws(() => i.decrypt([iv, tag, (data[0] === "A" ? "B" : "A") + data.slice(1)].join(".")));
});

test("input is validated", () => {
  assert.throws(() => i.parseIntegration({ ...r2, accountId: "nope" }), /account ID/);
  assert.throws(() => i.parseIntegration({ ...r2, key: "Bad Key" }), /key/);
  assert.throws(() => i.parseIntegration({ ...r2, endpoint: "http://x" }), /https/);
  assert.equal(i.parseIntegration({ ...r2, provider: "s3", region: "" }).region, "us-east-1");
});
