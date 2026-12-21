import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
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
