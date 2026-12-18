import { test } from "node:test";
import assert from "node:assert/strict";
import { findingsOf, pageFacts, pageFindings, score, siteFindings } from "./checks.ts";
import { astroBase, blocked, findTarget, matchRoute, readField, routePath, setBots, writeField } from "./targets.ts";
import { readAlt, showsImage, writeAlt } from "./alt.ts";
import { addSitemap, hasSitemap, removeSitemap } from "./sitemap.ts";

const HTML = `<!doctype html><html lang="en"><head><title>Hello &amp; welcome</title>
<meta name="viewport" content="width=device-width"><meta name="description" content="Short">
<link rel="canonical" href="/about/"><script type="application/ld+json">{"@type":"WebPage"}</script></head>
<body><h1>About</h1><main><p>Some words here.</p><img src="/a.png"><img src="/b.png" alt=""></main>
<a href="/blog/">Blog</a><a href="#top">top</a><a href="mailto:x@y.z">mail</a><script>var t = "<h1>no</h1>"</script></body></html>`;

test("pageFacts reads the head and body", () => {
  const f = pageFacts(HTML, "https://ex.com/about/");
  assert.equal(f.title, "Hello & welcome");
  assert.equal(f.description, "Short");
  assert.equal(f.canonical, "https://ex.com/about/");
  assert.deepEqual(f.h1, ["About"]);
  assert.deepEqual(f.links, ["https://ex.com/blog/"]);
  assert.deepEqual(f.jsonLd, [{ ok: true, types: ["WebPage"] }]);
  assert.deepEqual(f.images.map((i) => i.alt), [null, ""]);
  assert.equal(f.words, 3);
});

test("pageFindings flags what's wrong, with fixable fields", () => {
  const codes = pageFindings(pageFacts(HTML, "https://ex.com/about/")).map((f) => `${f.code}${f.fix ? `:${f.fix}` : ""}`);
  assert.deepEqual(codes, ["title-short:title", "description-short:description", "img-alt:alt", "thin", "og-image:ogImage", "keyword-none:keyword"]);
  assert.equal(pageFindings(pageFacts("", "https://ex.com/x", 404))[0].code, "page-error");
});

test("siteFindings: duplicates, broken links, site files; score drops", () => {
  const a = pageFacts(HTML, "https://ex.com/about/");
  const b = pageFacts(HTML, "https://ex.com/other/");
  const f = siteFindings([a, b], new Map([["https://ex.com/blog/", 404]]), { robots: true, sitemap: false, llms: true });
  assert.deepEqual([...new Set(f.map((x) => x.code))], ["title-duplicate", "description-duplicate", "link-broken", "sitemap-missing"]);
  assert.equal(score(2, []), 100);
  assert.ok(score(2, f) < 100);
});

const FILES = ["src/pages/index.astro", "src/pages/about.astro", "src/pages/blog/[slug].astro", "src/pages/[...lang]/contact.astro", "src/content/blog/hello.md", "src/pages/_partial.astro"];
const BLOG = { name: "blog", label: "Blog", path: "src/content/blog", format: "yaml-frontmatter", fields: [{ name: "title" }, { name: "excerpt" }], primary: "title" } as any;
const I18N = { defaultLocale: "en", locales: ["en", "tr"] };

test("matchRoute and findTarget", () => {
  assert.equal(matchRoute(FILES, "/")?.route, "/");
  assert.equal(matchRoute(FILES, "/about/")?.file, "src/pages/about.astro");
  assert.deepEqual(findTarget(FILES, [BLOG], "/about", "title", I18N), { kind: "settings", route: "/about", locale: null });
  assert.deepEqual(findTarget(FILES, [BLOG], "/tr/contact", "description", I18N), { kind: "settings", route: "/[...lang]/contact", locale: "tr" });
  assert.deepEqual(findTarget(FILES, [BLOG], "/blog/hello", "description", I18N), { kind: "entry", path: "src/content/blog/hello.md", collection: "blog", key: "excerpt" });
  assert.ok("error" in findTarget(FILES, [BLOG], "/blog/nope", "title", I18N));
  assert.ok("error" in findTarget(FILES, [BLOG], "/blog/hello", "ogImage", I18N));
  const paths = { tr: { about: "hakkimizda", blog: "yazilar" } };
  const files = ["src/pages/[...locale]/[about].astro", "src/pages/[...locale]/[blog]/[slug].astro", "src/content/blog/hello.md"];
  assert.deepEqual(findTarget(files, [BLOG], "/tr/hakkimizda/", "title", I18N, paths), { kind: "settings", route: "/[...locale]/about", locale: "tr" });
  assert.deepEqual(findTarget(files, [BLOG], "/tr/yazilar/hello", "description", I18N, paths), { kind: "entry", path: "src/content/blog/hello.md", collection: "blog", key: "excerpt" });
});

test("readField / writeField: page settings by locale, and frontmatter", () => {
  const t = { kind: "settings", route: "/about", locale: "tr" } as const;
  const json = writeField(t, "description", `{"/about":{"title":"About"}}`, "Hakkında");
  assert.deepEqual(JSON.parse(json), { "/about": { title: "About", translations: { tr: { seo: { description: "Hakkında" } } } } });
  assert.equal(readField(t, "description", json), "Hakkında");
  assert.equal(readField(t, "description", writeField(t, "description", json, "")), "");
  const e = { kind: "entry", path: "x.md", collection: "blog", key: "excerpt" } as const;
  const md = writeField(e, "description", "---\ntitle: Hi\n---\nBody\n", "New one");
  assert.equal(readField(e, "description", md), "New one");
  assert.match(md, /Body/);
});

test("robots bots: block and allow a group, keep the rest", () => {
  const base = "User-agent: *\nAllow: /\n\nSitemap: https://ex.com/sitemap-index.xml\n";
  const off = setBots(base, ["GPTBot", "CCBot"], false);
  assert.ok(blocked(off, "GPTBot") && blocked(off, "CCBot") && !blocked(off, "ClaudeBot"));
  assert.match(off, /Sitemap:/);
  assert.equal(setBots(off, ["GPTBot", "CCBot"], true).trim(), base.trim());
});

test("keyword: missing places are named, no keyword is not scored", () => {
  const f = pageFacts(HTML, "https://ex.com/about/");
  const k = pageFindings(f, "pricing").find((x) => x.code === "keyword-missing");
  assert.ok(k && /title/.test(k.hint) && /H1/.test(k.hint));
  assert.ok(!pageFindings(f, "about").some((x) => x.code === "keyword-missing" && /H1/.test(x.hint)));
  const none = findingsOf({ facts: [f], links: {}, files: { robots: true, sitemap: true, llms: true }, keywords: {} });
  assert.equal(none.score, score(1, none.findings.filter((x) => x.code !== "keyword-none")));
});

test("alt text in .astro tags and Markdown, by image path", () => {
  const astro = `---\nimport { Image } from "astro:assets";\n---\n<p>Çok güzel ş</p>\n<img src="/a.png">\n<Image src="/a.png" alt="old" width={2} />\n<img src={hero} alt="x">\n`;
  assert.ok(showsImage("p.astro", astro, "https://ex.com/a.png"));
  assert.equal(readAlt("p.astro", astro, "/a.png"), null);
  const out = writeAlt("p.astro", astro, "/a.png", 'A "red" ş');
  assert.equal((out.match(/alt="A &quot;red&quot; ş"/g) ?? []).length, 2);
  assert.match(out, /src=\{hero\} alt="x"/);
  assert.equal(writeAlt("p.astro", out, "/a.png", null).match(/alt=/g)?.length, 1);
  const md = 'Hi ğ ![old](/a.png "T") and ![b](/b.png)';
  assert.equal(writeAlt("x.md", md, "/a.png", "New [1]"), 'Hi ğ ![New \\[1\\]](/a.png "T") and ![b](/b.png)');
  assert.equal(readAlt("x.md", md, "/b.png"), "b");
  assert.ok(!showsImage("x.ts", md, "/a.png"));
});

test("sitemap integration add/remove; base path routes; schema field", () => {
  const cfg = `import { defineConfig } from "astro/config";\nexport default defineConfig({ site: "https://ex.com" });\n`;
  const on = addSitemap(cfg);
  assert.ok(hasSitemap(on) && /integrations:\s*\[gitupcmsSitemap\(\)\]/.test(on));
  assert.equal(addSitemap(on), on);
  assert.ok(!hasSitemap(removeSitemap(on)) && !/gitupcmsSitemap/.test(removeSitemap(on)));
  assert.equal(astroBase(`defineConfig({ base: "/docs" })`), "/docs");
  assert.equal(routePath("https://ex.com/docs/about/", "/docs"), "/about/");
  assert.equal(routePath("https://ex.com/docs", "/docs/"), "/");
  const t = { kind: "settings", route: "/about", locale: "tr" } as const;
  const json = writeField(t, "schema", "{}", '{"@type":"Organization"}');
  assert.deepEqual(JSON.parse(json), { "/about": { schema: '{"@type":"Organization"}' } });
  assert.equal(readField(t, "schema", json), '{"@type":"Organization"}');
});
