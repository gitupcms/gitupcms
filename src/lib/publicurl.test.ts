import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
const { assertPublicUrl, isPrivateAddress } = await import("./publicurl.ts");
const t = (key: string) => key;

test("isPrivateAddress: loopback, private, link-local (cloud metadata) and mapped IPv4", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:169.254.169.254"])
    assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ["8.8.8.8", "104.16.0.1", "172.32.0.1", "2606:4700::1111", "::ffff:8.8.8.8"]) assert.equal(isPrivateAddress(ip), false, ip);
});

test("assertPublicUrl: refuses private addresses on a hosted CMS, allows them on a local one", async () => {
  await assert.rejects(assertPublicUrl("http://169.254.169.254/latest/meta-data", t as any, false), /visual.err.privateUrl/);
  await assert.rejects(assertPublicUrl("http://127.0.0.1:4321", t as any, false), /privateUrl/);
  await assert.rejects(assertPublicUrl("http://[::1]:4321", t as any, false), /privateUrl/);
  await assert.rejects(assertPublicUrl("http://localhost:4321", t as any, false), /privateUrl/);
  await assertPublicUrl("http://127.0.0.1:4321", t as any, true);
  await assertPublicUrl("https://8.8.8.8/", t as any, false);
});
