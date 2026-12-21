import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
const v = await import("./visual.ts");

const site = (homepage: string | null = null) => ({ owner: "o", repo: "r", homepage, tree: { entries: [] }, octokit: {} }) as any;

test("previewUrl prefers the saved URL, then homepage, then deployed_url", async () => {
  assert.equal(await v.previewUrl(site()), null);
  v.saveDeployedUrl(site(), "https://deployed.example.com");
  assert.equal(await v.previewUrl(site()), "https://deployed.example.com");
  assert.equal(await v.previewUrl(site("https://home.example.com")), "https://home.example.com");
  v.savePreviewUrl(site(), "https://saved.example.com");
  assert.equal(await v.previewUrl(site("https://home.example.com")), "https://saved.example.com");
  v.savePreviewUrl(site(), null);
  assert.equal(await v.previewUrl(site("https://home.example.com")), "https://home.example.com");
});
