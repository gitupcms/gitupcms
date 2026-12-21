import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { assetManifest, hasScopes, redirectRules, workerName } from "./cloudflare.ts";

test("workerName turns a repo name into a valid Worker name", () => {
  assert.equal(workerName("My_Site.v2"), "my-site-v2");
  assert.equal(workerName("--x--"), "x");
  assert.equal(workerName("___"), "site");
  assert.equal(workerName("a".repeat(70)).length, 63);
});

test("assetManifest lists every file with wrangler's hash, minus the skipped ones", () => {
  const dir = mkdtempSync(join(tmpdir(), "gitupcms-assets-"));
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

test("redirectRules turns Astro's meta-refresh pages into HTTP redirects", () => {
  const dir = mkdtempSync(join(tmpdir(), "gitupcms-redirects-"));
  const page = (to: string) => `<!doctype html><title>Redirecting to: ${to}</title><meta http-equiv="refresh" content="2;url=${to}"><body><a href="${to}">x</a></body>`;
  try {
    mkdirSync(join(dir, "old"));
    mkdirSync(join(dir, "en"));
    writeFileSync(join(dir, "index.html"), page("/en/"));
    writeFileSync(join(dir, "old", "index.html"), page("/new/"));
    writeFileSync(join(dir, "en", "index.html"), "<!doctype html><title>Home</title><h1>Redirecting to: nowhere</h1>");
    assert.deepEqual(redirectRules(dir).sort(), ["/ /en/ 302", "/old /new/ 301", "/old/ /new/ 301"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("hasScopes requires every scope, comma-separated", () => {
  const required = ["workers-scripts.admin", "workers-ci.write"];
  assert.equal(hasScopes("offline_access,workers-scripts.admin,workers-ci.write", required), true);
  assert.equal(hasScopes("offline_access, workers-scripts.admin , workers-ci.write", required), true);
  assert.equal(hasScopes("offline_access,workers-scripts.admin", required), false);
  assert.equal(hasScopes("workers-ci.write", required), false);
  assert.equal(hasScopes(null, required), false);
  assert.equal(hasScopes(undefined, required), false);
});
