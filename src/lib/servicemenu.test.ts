import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const { copyValues, hasSubServices, pageExists, readSubs, renameLinks, renamePosts, renameServices, slugify, subId, syncLocale, syncNavigation, writeSubs } = await import("./servicemenu.ts");

const site = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), "servicemenu-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
};
const read = (dir: string, path: string) => readFileSync(join(dir, path), "utf8");
const md = (fm: string, body = "Body.") => `---\n${fm}\n---\n${body}\n`;

test("servicemenu: slugs are ASCII, sub-service ids fall back to their position", () => {
  assert.equal(slugify("Ekran Değişimi & Tamir"), "ekran-degisimi-tamir");
  assert.equal(slugify("Işık"), "isik");
  assert.equal(slugify("إصلاح"), "");
  assert.equal(subId("إصلاح", 2), "sub-3");
  assert.equal(subId("Battery swap", 0), "battery-swap");
});

test("servicemenu: subs are read in block and inline form and written back as a block", () => {
  const block = md('title: "A"\nsubs:\n  - "One"\n  - Two\norder: 1');
  assert.deepEqual(readSubs(block), ["One", "Two"]);
  assert.deepEqual(readSubs(md('title: "A"\nsubs: ["X", "Y"]')), ["X", "Y"]);
  assert.deepEqual(readSubs(md('title: "A"')), []);
  const out = writeSubs(block, ["New"]);
  assert.deepEqual(readSubs(out), ["New"]);
  assert.match(out, /^order: 1$/m);
  assert.deepEqual(readSubs(writeSubs(md('title: "A"'), ["$&"])), ["$&"]);
});

test("servicemenu: links to renamed services follow in one pass, longer and unrelated ids untouched", () => {
  const ids = { drains: "laptop-repair", "laptop-repair": "screens", heating: "heating" };
  assert.equal(
    renameLinks('"/services/drains/" "/services/drains/#x" "/services/drains-2/" "/services/laptop-repair/" "/services/heating/"', ids),
    '"/services/laptop-repair/" "/services/laptop-repair/#x" "/services/drains-2/" "/services/screens/" "/services/heating/"',
  );
});

test("servicemenu: service files take the default language's title, urlSlugs each language's, references follow", () => {
  const dir = site({
    "src/content/services/en/drains.md": md('title: "Laptop Repair"\norder: 1'),
    "src/content/services/en/heating.md": md('title: "Laptop repair"\norder: 2'),
    "src/content/services/tr/drains.md": md('title: "Laptop Tamiri"\nurlSlug: "kanalizasyonlar"\norder: 1'),
    "src/content/services/tr/heating.md": md('title: "Laptop tamiri"\norder: 2'),
    "src/content/menus/en.json": JSON.stringify({ header: [{ label: "D", href: "/services/drains/" }] }),
    "src/content/locations/en/kadikoy.md": md('title: "K"', "See [it](/services/heating/)."),
  });
  try {
    assert.deepEqual(renameServices(dir, "en"), { drains: "laptop-repair", heating: "laptop-repair-2" });
    assert.deepEqual(readdirSync(join(dir, "src/content/services/tr")).sort(), ["laptop-repair-2.md", "laptop-repair.md"]);
    assert.match(read(dir, "src/content/services/tr/laptop-repair.md"), /^urlSlug: "laptop-tamiri"$/m);
    assert.match(read(dir, "src/content/services/tr/laptop-repair-2.md"), /^urlSlug: "laptop-tamiri-2"$/m);
    assert.match(read(dir, "src/content/services/en/laptop-repair.md"), /^title: "Laptop Repair"\nurlSlug: "laptop-repair"$/m);
    assert.match(read(dir, "src/content/menus/en.json"), /\/services\/laptop-repair\//);
    assert.match(read(dir, "src/content/locations/en/kadikoy.md"), /\/services\/laptop-repair-2\//);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("servicemenu: service menus are rebuilt with sub-services, dead links and static panels go", () => {
  const services = [
    { id: "screens", title: "Screens", order: 1, subs: ["Glass", "إصلاح"] },
    { id: "batteries", title: "Batteries", order: 2, subs: [] },
  ];
  const menus: Record<string, any[]> = {
    header: [
      { label: "Emergency", href: "/services/", type: "emergency", children: [{ label: "Emergency plumber", href: "/services/plumbing/" }] },
      { label: "Repairs", href: "/services/", type: "repairs", children: [{ label: "Plumbing", href: "/services/plumbing/", children: [{ label: "Taps", href: "/services/plumbing/" }] }] },
      { label: "Renovations", href: "/services/building/", type: "renovations" },
      { label: "Landlords", href: "/contact/", type: "landlords" },
      { label: "About", href: "/about/", type: "about", children: [{ label: "Places", href: "/locations/" }, { label: "Contact", href: "/contact/" }] },
    ],
  };
  const text: Record<string, any> = {
    mega: { renovations: { items: [{ href: "/services/building/" }] }, landlords: { quicklinks: [{ label: "Boilers", href: "/services/heating/" }] }, about: { title: "About" } },
    footer: { columns: [{ title: "Ours", links: [{ label: "Plumbing", href: "/services/plumbing/" }, { label: "All", href: "/services/" }] }, { title: "Useful", links: [{ label: "Post", href: "/blog/gone/" }, { label: "Contact", href: "/contact/" }] }] },
  };
  const exists = (href: string) => !["/locations/", "/blog/gone/"].includes(href) && !/^\/services\/(plumbing|building|heating)\//.test(href);
  assert.deepEqual(syncLocale(menus, text, services, exists).sort(), ["landlords", "renovations"]);
  assert.deepEqual(menus.header.map((i) => i.type), ["emergency", "repairs", "about"]);
  assert.deepEqual(menus.header[0].children, [{ label: "Screens", href: "/services/screens/" }, { label: "Batteries", href: "/services/batteries/" }]);
  assert.deepEqual(menus.header[1].children, [
    { label: "Screens", href: "/services/screens/", children: [{ label: "Glass", href: "/services/screens/#glass" }, { label: "إصلاح", href: "/services/screens/#sub-2" }] },
    { label: "Batteries", href: "/services/batteries/" },
  ]);
  assert.deepEqual(menus.header[2].children, [{ label: "Contact", href: "/contact/" }]);
  assert.deepEqual(Object.keys(text.mega), ["about"]);
  assert.deepEqual(text.footer.columns[0].links.map((l: any) => l.href), ["/services/screens/", "/services/batteries/", "/services/"]);
  assert.deepEqual(text.footer.columns[1].links.map((l: any) => l.href), ["/contact/"]);
});

test("servicemenu: syncNavigation reads the site's files in every locale", () => {
  const dir = site({
    "src/content/services/de/screens.md": md('title: "Bildschirme"\norder: 1\nsubs:\n  - "Glas"'),
    "src/content/menus/de.json": JSON.stringify({ header: [{ label: "R", href: "/services/", children: [{ label: "x", href: "/services/old/" }] }, { label: "Blog", href: "/blog/" }] }),
    "src/content/posts/de/.keep": "",
  });
  try {
    syncNavigation(dir, ["de", "fr"]);
    const menus = JSON.parse(read(dir, "src/content/menus/de.json"));
    assert.deepEqual(menus.header, [{ label: "R", href: "/services/", children: [{ label: "Bildschirme", href: "/services/screens/" }] }]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("servicemenu: a template has sub-services by its schema or its sample pages", () => {
  const schema = site({ "src/content.config.ts": "const services = defineCollection({ schema: z.object({ subs: z.array(z.string()) }) });\nconst posts = defineCollection({});" });
  const other = site({ "src/content.config.ts": "const services = defineCollection({ schema: z.object({ title: z.string() }) });\nconst posts = defineCollection({ schema: z.object({ subs: z.string() }) });" });
  const sample = site({ "src/content/services/en/a.md": md('title: "A"\nsubs:\n  - "B"') });
  try {
    assert.equal(hasSubServices(schema), true);
    assert.equal(hasSubServices(other), false);
    assert.equal(hasSubServices(sample), true);
  } finally {
    for (const d of [schema, other, sample]) rmSync(d, { recursive: true, force: true });
  }
});

test("servicemenu: the repair-services-starter template has sub-services", () => {
  assert.equal(hasSubServices(join(process.cwd(), "apps", "repair-services-starter")), true);
});

test("servicemenu: a declared collection whose folder is gone has no pages, static pages stay", () => {
  const dir = site({
    "src/content.config.ts": 'const locations = defineCollection({ loader: glob({ base: "./src/content/locations", pattern: "**/*.md" }) });\nconst posts = defineCollection({ loader: glob({ base: "./src/content/posts" }) });',
    "src/content/menu-locations.json": "[]",
    "src/content/posts/tr/.keep": "",
    "src/content/services/tr/a.md": md('title: "A"'),
  });
  assert.equal(pageExists(dir, "tr", "/locations/"), false);
  assert.equal(pageExists(dir, "tr", "/locations/x/"), false);
  assert.equal(pageExists(dir, "tr", "/blog/"), false);
  assert.equal(pageExists(dir, "tr", "/services/a/"), true);
  assert.equal(pageExists(dir, "tr", "/about/"), true);
  assert.equal(pageExists(dir, "tr", "/contact/#form"), true);
  rmSync(dir, { recursive: true });
});

test("servicemenu: copyValues keeps the source's raw lines and leaves missing keys alone", () => {
  const out = copyValues(md('title: "X"\norder: 9\nicon: "bolt"'), md('title: "Y"\norder: 2\nimage: "/a.jpg"\nicon: "wrench"'), ["icon", "image", "order"]);
  assert.equal(out, md('title: "X"\norder: 2\nicon: "wrench"'));
});

test("servicemenu: posts are named after their new titles too; a template without urlSlugs gets none", () => {
  const dir = site({
    "src/content/posts/tr/roof.md": md('title: "Halı ne kadar dayanır?"\nurlSlug: "bir-cati"'),
    "src/content/posts/en/roof.md": md('title: "How long does a carpet last?"', "See [this](/blog/roof/) and [that](/services/roof/)."),
  });
  try {
    assert.deepEqual(renamePosts(dir, "tr"), { roof: "hali-ne-kadar-dayanir" });
    assert.match(read(dir, "src/content/posts/tr/hali-ne-kadar-dayanir.md"), /^urlSlug: "hali-ne-kadar-dayanir"$/m);
    const en = read(dir, "src/content/posts/en/hali-ne-kadar-dayanir.md");
    assert.match(en, /^urlSlug: "how-long-does-a-carpet-last"$/m);
    assert.match(en, /\(\/blog\/hali-ne-kadar-dayanir\/\) and \[that\]\(\/services\/roof\/\)/);
    const plain = site({ "src/content/posts/en/a.md": md('title: "New name"'), "src/content/posts/en/b.md": md('title: "Why does washing a carpet at home fail? The most common mistakes"') });
    assert.deepEqual(renamePosts(plain, "en"), { a: "new-name", b: "why-does-washing-a-carpet-at-home-fail-the-most-common" });
    assert.doesNotMatch(read(plain, "src/content/posts/en/new-name.md"), /urlSlug/);
    rmSync(plain, { recursive: true, force: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
