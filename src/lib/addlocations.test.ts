import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { guessCountry, locationsLabel, restoreLocationFiles, restoreLocationLinks, supportsLocations } from "./addlocations.ts";
import { addLocationLocales, writeLocationPages } from "./geo.ts";

const temp = () => mkdtempSync(join(tmpdir(), "addlocations-"));

test("addlocations: the menus' About children and the footer column get the link back where the template has it", () => {
  const menus = {
    header: [
      { label: "Services", href: "/services/", children: [{ label: "Plumbing", href: "/services/plumbing/" }] },
      { label: "Hakkımızda", href: "/about/", type: "about", children: [{ label: "İletişim", href: "/contact/" }, { label: "Hakkımızda", href: "/about/" }] },
    ],
    footer: [{ label: "Hakkımızda", href: "/about/" }],
  };
  const site = { footer: { columns: [{ title: "Hizmetler", links: [{ label: "Tesisat", href: "/services/plumbing/" }] }, { title: "Faydalı", links: [{ label: "İletişim", href: "/contact/" }, { label: "Hakkımızda", href: "/about/" }, { label: "Destek", href: "/contact/" }, { label: "Hizmetler", href: "/services/" }] }] } };
  assert.equal(restoreLocationLinks(menus, site, locationsLabel("tr")), true);
  assert.deepEqual(menus.header[1].children.map((l) => l.href), ["/contact/", "/locations/", "/about/"]);
  assert.equal(menus.header[1].children[1].label, "Konumlar");
  assert.deepEqual(menus.header[0].children.map((l) => l.href), ["/services/plumbing/"]);
  assert.deepEqual(menus.footer.map((l) => l.href), ["/about/"]);
  assert.deepEqual(site.footer.columns[1].links.map((l) => l.href), ["/contact/", "/about/", "/contact/", "/locations/", "/services/"]);
  assert.deepEqual(site.footer.columns[0].links.map((l) => l.href), ["/services/plumbing/"]);
  // Twice: nothing more.
  assert.equal(restoreLocationLinks(menus, site, "Konumlar"), false);
  assert.equal(locationsLabel("pt-br"), "Locais");
  assert.equal(locationsLabel("ja"), "Locations");
});

test("addlocations: restoreLocationFiles writes only the files that got a link", () => {
  const dir = temp();
  try {
    const content = join(dir, "src", "content");
    mkdirSync(join(content, "menus"), { recursive: true });
    mkdirSync(join(content, "site"), { recursive: true });
    writeFileSync(join(content, "menus", "en.json"), JSON.stringify({ header: [{ label: "About", href: "/about/", children: [{ label: "Contact", href: "/contact/" }] }] }));
    const site = JSON.stringify({ footer: { columns: [] } });
    writeFileSync(join(content, "site", "en.json"), site);
    restoreLocationFiles(dir, ["en", "de"]);
    assert.deepEqual(JSON.parse(readFileSync(join(content, "menus", "en.json"), "utf8")).header[0].children[1], { label: "Locations", href: "/locations/" });
    assert.equal(readFileSync(join(content, "site", "en.json"), "utf8"), site);
    assert.equal(existsSync(join(content, "menus", "de.json")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("addlocations: locale folders are created, pages already there stay and the same slug is skipped", () => {
  const dir = temp();
  try {
    addLocationLocales(dir, ["tr", "ar", "../x"]);
    const root = join(dir, "src", "content", "locations");
    assert.deepEqual(readdirSync(root).sort(), ["ar", "tr"]);
    const kept = "---\ntitle: Kadıköy\ndraft: false\n---\n\nOur own text.\n";
    writeFileSync(join(root, "tr", "kadikoy.md"), kept);
    const written = writeLocationPages(dir, { country: "TR", areaType: "ilce", places: [{ name: "Kadıköy", parent: "İstanbul" }, { name: "Üsküdar", parent: "İstanbul" }] }, { keep: true });
    assert.equal(readFileSync(join(root, "tr", "kadikoy.md"), "utf8"), kept);
    assert.deepEqual(written.map((f) => f.slice(root.length + 1).split(/[\\/]/).join("/")).sort(), ["ar/kadikoy.md", "ar/uskudar.md", "tr/uskudar.md"]);
    // Ordered after the pages already there.
    assert.match(readFileSync(join(root, "tr", "uskudar.md"), "utf8"), /^order: 2$/m);
    assert.match(readFileSync(join(root, "tr", "uskudar.md"), "utf8"), /^draft: true$/m);
    assert.deepEqual(writeLocationPages(dir, { country: "TR", areaType: "ilce", places: [{ name: "Üsküdar", parent: "İstanbul" }] }, { keep: true }), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("addlocations: a template supports location pages with its collection and route, the country comes from the settings", () => {
  const config = 'const locations = defineCollection({ loader: glob({ base: "./src/content/locations", pattern: "**/*.md" }) });';
  const routes = ["src/pages/[...locale]/[locations]/index.astro", "src/pages/[...locale]/[locations]/[slug].astro"];
  assert.equal(supportsLocations(routes, config), true);
  assert.equal(supportsLocations(["src/pages/locations/[slug].astro"], config), true);
  assert.equal(supportsLocations(routes, "const posts = defineCollection({});"), false);
  assert.equal(supportsLocations(["src/pages/[...locale]/[services]/index.astro"], config), false);
  assert.equal(supportsLocations(routes, null), false);
  assert.equal(guessCountry({ country: "de" }, "tr"), "DE");
  assert.equal(guessCountry({ address: "10 Main St, Springfield, United States" }, "tr"), "US");
  assert.equal(guessCountry({ address: "Kadıköy, İstanbul" }, "tr"), "TR");
  assert.equal(guessCountry(null, "ja"), "OTHER");
});
