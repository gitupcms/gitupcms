import { strict as assert } from "node:assert";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

test("dropGeoPages off removes links to /locations/ from site texts, keeps the rest", () => {
  const dir = site();
  try {
    mkdirSync(join(dir, "src/content/site"), { recursive: true });
    const links = [{ label: "Contact", href: "/contact/" }, { label: "Locations", href: "/locations/" }, { label: "Riverside", href: "/locations/riverside/" }];
    writeFileSync(join(dir, "src/content/site/en.json"), JSON.stringify({ mega: { about: { links } }, title: "x" }));
    const untouched = '{"title":  "y"}';
    writeFileSync(join(dir, "src/content/site/de.json"), untouched);
    dropGeoPages(dir, false);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, "src/content/site/en.json"), "utf8")), { mega: { about: { links: [links[0]] } }, title: "x" });
    assert.equal(readFileSync(join(dir, "src/content/site/de.json"), "utf8"), untouched);
  } finally {
    rmSync(dir, { recursive: true, force: true });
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

test("starter menus keep the English `type` keys in every language (the header picks mega panels by them)", () => {
  const types = (o: unknown, p = ""): [string, unknown][] =>
    Array.isArray(o) ? o.flatMap((v, i) => types(v, `${p}[${i}]`)) : o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => (k === "type" ? [[p, v] as [string, unknown]] : types(v, `${p}.${k}`))) : [];
  for (const app of readdirSync("apps")) {
    const dir = join("apps", app, "src/content/menus");
    if (!existsSync(join(dir, "en.json"))) continue;
    const en = Object.fromEntries(types(JSON.parse(readFileSync(join(dir, "en.json"), "utf8"))));
    for (const file of readdirSync(dir)) for (const [path, type] of types(JSON.parse(readFileSync(join(dir, file), "utf8")))) assert.equal(type, en[path], `${app}/${file} ${path}`);
  }
});
