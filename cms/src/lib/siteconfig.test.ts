import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
process.env.BETTER_AUTH_SECRET = "test-secret";
const { parseSiteConfig } = await import("./siteconfig.ts");
const { checkReviewBranch } = await import("./review.ts");

test("external URL libraries and preview templates", () => {
  const config = parseSiteConfig(
    { libraries: [{ key: "ext", name: "External", source: "url", base: "https://img.example.com/", path: "x" }], publishing: { mode: "review", preview: "https://{branch}.site.pages.dev" } },
    [],
  );
  assert.deepEqual(config.libraries[0], { key: "ext", name: "External", source: "url", path: "", bucket: undefined, link: "cdn", base: "https://img.example.com/", maxSizeMb: 0, types: [] });
  assert.equal(parseSiteConfig({ libraries: [{ key: "any", source: "url" }] }, []).libraries[0].base, "");
  assert.equal(config.publishing.preview, "https://{branch}.site.pages.dev");
  assert.throws(() => parseSiteConfig({ publishing: { preview: "javascript:alert(1)" } }, []), /preview URL/);
});

test("review branches from the client must be ours", () => {
  assert.equal(checkReviewBranch("gitupcms/visual/abc"), "gitupcms/visual/abc");
  for (const bad of ["main", "gitupcms/../main", "gitupcms/a b", 1]) assert.throws(() => checkReviewBranch(bad), /Invalid review branch/);
});
