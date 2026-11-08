import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { assetManifest, workerName } from "./cloudflare.ts";

test("workerName turns a repo name into a valid Worker name", () => {
  assert.equal(workerName("My_Site.v2"), "my-site-v2");
  assert.equal(workerName("--x--"), "x");
  assert.equal(workerName("___"), "site");
  assert.equal(workerName("a".repeat(70)).length, 63);
});

test("assetManifest lists every file with wrangler's hash, minus the skipped ones", () => {
  const dir = mkdtempSync(join(tmpdir(), "wuppy-assets-"));
  try {
    mkdirSync(join(dir, "en"));
    writeFileSync(join(dir, "index.html"), "<h1>Hi</h1>");
    writeFileSync(join(dir, "en", "index.html"), "<h1>Hi</h1>");
    writeFileSync(join(dir, "_redirects"), "/a /b 301");
    const m = assetManifest(dir, ["/_redirects"]);
    assert.deepEqual(Object.keys(m).sort(), ["/en/index.html", "/index.html"]);
    // sha256(base64("<h1>Hi</h1>") + "html"), first 32 hex chars.
    assert.equal(m["/index.html"].hash, "337ed087de5d5b2753ad3a2e8a3d81db");
    assert.equal(m["/en/index.html"].hash, m["/index.html"].hash);
    assert.equal(m["/index.html"].size, 11);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
