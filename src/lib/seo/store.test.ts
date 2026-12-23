import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
process.env.BETTER_AUTH_SECRET = "test-secret";
const s = await import("./store.ts");

test("the last PageSpeed result is saved per strategy and read back", () => {
  assert.deepEqual(s.lastPageSpeed("o", "r"), { mobile: null, desktop: null });
  s.savePageSpeed("o", "r", "mobile", "https://ex.com/", JSON.stringify({ scores: { performance: 70 } }), 1000);
  s.savePageSpeed("o", "r", "desktop", "https://ex.com/", JSON.stringify({ scores: { performance: 90 } }), 2000);
  assert.deepEqual(s.lastPageSpeed("o", "r"), {
    mobile: { url: "https://ex.com/", at: 1000, json: JSON.stringify({ scores: { performance: 70 } }) },
    desktop: { url: "https://ex.com/", at: 2000, json: JSON.stringify({ scores: { performance: 90 } }) },
  });
  s.savePageSpeed("o", "r", "mobile", "https://ex.com/", JSON.stringify({ scores: { performance: 80 } }), 3000);
  assert.equal(s.lastPageSpeed("o", "r").mobile?.at, 3000);
});

test("a PageSpeed key works on every site of the account; a site's own comes first", () => {
  assert.equal(s.pagespeedKey("key-owner", "b"), null);
  s.savePagespeedKey("key-owner", "a", "account-key-1");
  assert.equal(s.pagespeedKey("key-owner", "b"), "account-key-1");
  assert.equal(s.ownsPagespeedKey("key-owner", "b"), false);
  assert.equal(s.pagespeedKey("someone-else", "b"), null);
  s.savePagespeedKey("key-owner", "b", "own-key-2");
  assert.deepEqual([s.pagespeedKey("key-owner", "a"), s.pagespeedKey("key-owner", "b")], ["account-key-1", "own-key-2"]);
  s.savePagespeedKey("key-owner", "b", "");
  assert.equal(s.pagespeedKey("key-owner", "b"), "account-key-1");
});
