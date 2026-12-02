import { strict as assert } from "node:assert";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { dropGeoPages } from "./geo.ts";

const site = () => mkdtempSync(join(tmpdir(), "gitupcms-geo-"));

test("dropGeoPages off removes the location pages, on keeps them", () => {
  const dir = site();
  try {
    mkdirSync(join(dir, "src/content/locations/en"), { recursive: true });
    writeFileSync(join(dir, "src/content/locations/en/riverside.md"), "---\ntitle: IT consulting in Riverside\n---\n");
    dropGeoPages(dir, false);
    assert.equal(existsSync(join(dir, "src/content/locations")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const kept = site();
  try {
    mkdirSync(join(kept, "src/content/locations/en"), { recursive: true });
    writeFileSync(join(kept, "src/content/locations/en/riverside.md"), "---\ntitle: IT consulting in Riverside\n---\n");
    dropGeoPages(kept, true);
    assert.equal(existsSync(join(kept, "src/content/locations/en/riverside.md")), true);
  } finally {
    rmSync(kept, { recursive: true, force: true });
  }
});

test("dropGeoPages off is fine when the folder is missing", () => {
  const dir = site();
  try {
    assert.doesNotThrow(() => dropGeoPages(dir, false));
    assert.equal(existsSync(join(dir, "src/content/locations")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
