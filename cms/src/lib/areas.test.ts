import { strict as assert } from "node:assert";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { areaLevel, defaultAreaType, levelsFor, parseGeoPages, slugifyPlace, splitPlaces, AREA_COUNTRIES, COUNTRY_CODES } from "./areas.ts";
import { locationLocales, writeLocationPages } from "./geo.ts";
import en from "./i18n/en.ts";

const site = () => {
  const dir = mkdtempSync(join(tmpdir(), "gitupcms-areas-"));
  for (const locale of ["en", "de"]) {
    mkdirSync(join(dir, "src/content/locations", locale), { recursive: true });
    writeFileSync(join(dir, "src/content/locations", locale, "riverside.md"), "---\ntitle: Sample\n---\n\nSample body.\n");
  }
  return dir;
};

test("every area level has a label in the admin's languages", () => {
  const keys = Object.values(AREA_COUNTRIES).flatMap((levels) => levels.map((level) => level.labelKey));
  assert.deepEqual(keys.filter((key) => !(key in en)), []);
});

test("slugifyPlace: Turkish letters and accents become an ASCII dash slug", () => {
  assert.equal(slugifyPlace("Kadıköy"), "kadikoy");
  assert.equal(slugifyPlace("Şişli"), "sisli");
  assert.equal(slugifyPlace("Çağlayan"), "caglayan");
  assert.equal(slugifyPlace("Göreme"), "goreme");
  assert.equal(slugifyPlace("Saint-Étienne"), "saint-etienne");
  assert.equal(slugifyPlace("  "), "");
});

test("the city-list level is the default, and splitPlaces trims and removes duplicates", () => {
  assert.equal(defaultAreaType("TR"), "ilce");
  assert.equal(defaultAreaType("US"), "city");
  assert.equal(defaultAreaType("PT"), "concelho");
  assert.equal(defaultAreaType("OTHER"), "city");
  assert.deepEqual(splitPlaces("Kadıköy\n Üsküdar \nkadıköy\n\nAtaşehir"), ["Kadıköy", "Üsküdar", "Ataşehir"]);
  assert.equal(splitPlaces(Array.from({ length: 140 }, (_, i) => `Place ${i}`).join("\n")).length, 100);
});

test("every country has a top state level and one city level; countries without a row use OTHER's", () => {
  for (const levels of Object.values(AREA_COUNTRIES)) {
    assert.equal(levels[0].data, "state");
    assert.equal(levels.filter((l) => l.data === "city").length, 1);
  }
  assert.ok(COUNTRY_CODES.includes("SA") && COUNTRY_CODES.includes("CA") && COUNTRY_CODES.at(-1) === "OTHER");
  assert.equal(levelsFor("SA"), AREA_COUNTRIES.OTHER);
  assert.equal(defaultAreaType("CA"), "city");
  assert.equal(areaLevel("AR", "region")?.data, "state");
  assert.deepEqual(parseGeoPages({ country: "ar", areaType: "city", places: ["Rosario"] }), { value: { country: "AR", areaType: "city", parent: undefined, places: ["Rosario"] } });
});

test("parseGeoPages accepts a place list and keeps the old true/false values", () => {
  assert.deepEqual(parseGeoPages(undefined), { value: false });
  assert.deepEqual(parseGeoPages(true), { value: true });
  assert.deepEqual(parseGeoPages({ country: "tr", areaType: "ilce", parent: " İstanbul ", places: ["Kadıköy", "kadıköy"] }), {
    value: { country: "TR", areaType: "ilce", parent: "İstanbul", places: ["Kadıköy"] },
  });
});

test("parseGeoPages rejects unknown keys, too many places and long text", () => {
  assert.ok("error" in parseGeoPages({ country: "XX", areaType: "ilce", places: [] }));
  assert.ok("error" in parseGeoPages({ country: "TR", areaType: "state", places: [] }));
  assert.ok("error" in parseGeoPages({ country: "TR", areaType: "ilce", places: Array.from({ length: 101 }, (_, i) => `Place ${i}`) }));
  assert.equal((parseGeoPages({ country: "TR", areaType: "ilce", places: Array.from({ length: 100 }, (_, i) => `Place ${i}`) }) as { value: { places: string[] } }).value.places.length, 100);
  assert.ok("error" in parseGeoPages({ country: "TR", areaType: "ilce", places: ["x".repeat(81)] }));
  assert.ok("error" in parseGeoPages({ country: "TR", areaType: "ilce", parent: "x".repeat(81), places: [] }));
});

test("writeLocationPages replaces the sample pages with drafts in every kept locale", () => {
  const dir = site();
  try {
    const written = writeLocationPages(dir, { country: "TR", areaType: "ilce", parent: "İstanbul", places: ["Kadıköy", "Üsküdar", "Kadıköy"] });
    assert.deepEqual(locationLocales(dir), ["de", "en"]);
    assert.equal(written.length, 4);
    for (const locale of ["en", "de"]) {
      assert.equal(existsSync(join(dir, "src/content/locations", locale, "riverside.md")), false);
      for (const slug of ["kadikoy", "uskudar"]) {
        const file = join(dir, "src/content/locations", locale, `${slug}.md`);
        assert.equal(existsSync(file), true);
        const text = readFileSync(file, "utf8");
        assert.match(text, new RegExp(`^place: "${slug === "kadikoy" ? "Kadıköy" : "Üsküdar"}"$`, "m"));
        assert.match(text, /^areaType: ilce$/m);
        assert.match(text, /^parent: "İstanbul"$/m);
        assert.match(text, /^country: TR$/m);
        assert.match(text, /^draft: true$/m);
        assert.doesNotMatch(text, /Sample body/);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("writeLocationPages is a no-op without places or a locations folder", () => {
  const dir = site();
  try {
    assert.deepEqual(writeLocationPages(dir, { country: "TR", areaType: "ilce", places: [] }), []);
    assert.equal(existsSync(join(dir, "src/content/locations", "en", "riverside.md")), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const empty = mkdtempSync(join(tmpdir(), "gitupcms-areas-"));
  try {
    assert.deepEqual(writeLocationPages(empty, { country: "TR", areaType: "ilce", places: ["Kadıköy"] }), []);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});
