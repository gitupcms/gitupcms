import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSettings, routePattern, setupChanges } from "./pagesettings.ts";
import { breadcrumbSchema, dedupeHead } from "../../apps/astro-tailwind-business-starter/src/components/gitupcms/seo.mjs";

test("routePattern follows Astro.routePattern", () => {
  assert.equal(routePattern("src/pages/index.astro"), "/");
  assert.equal(routePattern("src/pages/[...locale]/index.astro"), "/[...locale]");
  assert.equal(routePattern("src/pages/[...locale]/about.astro"), "/[...locale]/about");
  assert.equal(routePattern("src/pages/docs/intro.mdx"), "/docs/intro");
  // Translated section folders keep the English key the theme's page-settings.ts reads.
  const paths = { tr: { services: "hizmetler", "international-patients": "uluslararasi-hastalar" } };
  assert.equal(routePattern("src/pages/[...locale]/[services]/[slug].astro", paths), "/[...locale]/services/[slug]");
  assert.equal(routePattern("src/pages/[...locale]/[international_patients].astro", paths), "/[...locale]/international-patients");
  assert.equal(routePattern("src/pages/[...locale]/[services]/index.astro"), "/[...locale]/[services]");
});

test("cleanSettings drops empty values and checks types", () => {
  assert.deepEqual(cleanSettings({ title: " About ", draft: false, seo: { title: "", noindex: true }, og: {}, schema: '{"@type":"WebPage"}' }), { title: "About", seo: { noindex: true }, schema: '{"@type":"WebPage"}' });
  assert.throws(() => cleanSettings({ draft: "yes" }));
  assert.throws(() => cleanSettings({ schema: "{nope" }));
  assert.throws(() => cleanSettings({ seo: { title: "x".repeat(501) } }));
  // Other languages keep only their texts; empty languages are dropped.
  assert.deepEqual(cleanSettings({ translations: { tr: { title: " Hakkında ", seo: { title: "Hakkımızda", noindex: true }, og: { image: "/x.png" } }, de: { title: "" } } }), { translations: { tr: { title: "Hakkında", seo: { title: "Hakkımızda" } } } });
  assert.throws(() => cleanSettings({ translations: { "../x": { title: "a" } } }));
  assert.throws(() => cleanSettings({ translations: ["tr"] }));
});

test("setupChanges adds the collection and the components to layouts, no packages", () => {
  const files = new Map([
    ["astro.config.mjs", 'import { defineConfig } from "astro/config";\nimport mdx from "@astrojs/mdx";\n\nexport default defineConfig({\n  integrations: [mdx()],\n});\n'],
    ["src/layouts/Base.astro", "---\nconst { title } = Astro.props;\n---\n<html><head><title>{title}</title></head><body><slot /></body></html>\n"],
    ["src/pages/index.astro", "---\n---\n<p>hi</p>\n"],
  ]);
  const out = setupChanges(files, { "PageSeo.astro": "seo", "PageCode.astro": "code", "page-settings.ts": "lib", "sitemap-filter.mjs": "f" });
  assert.equal(out.get("src/components/gitupcms/PageSeo.astro"), "seo");
  assert.equal(out.get("src/content/page-settings.json"), "{}\n");
  // Settings saved before the setup are kept.
  assert.equal(setupChanges(new Map([...files, ["src/content/page-settings.json", '{"/":{"title":"x"}}']]), {}).has("src/content/page-settings.json"), false);
  assert.ok(!out.has("package.json"));
  // No sitemap(): no filter, but the gitupcms-seo integration.
  assert.ok(!out.has("src/components/gitupcms/sitemap-filter.mjs"));
  assert.match(out.get("astro.config.mjs")!, /import gitupcmsSeo from "\.\/src\/components\/gitupcms\/seo\.mjs";\n\nexport default/);
  assert.match(out.get("astro.config.mjs")!, /integrations: \[gitupcmsSeo\(\), mdx\(\)\]/);
  assert.match(out.get("src/content.config.ts")!, /pageSettings/);
  assert.match(out.get("src/content.config.ts")!, /file\(["']src\/content\/page-settings\.json["']\)/);
  const layout = out.get("src/layouts/Base.astro")!;
  assert.match(layout, /^---\nimport PageSeo from "\.\.\/components\/gitupcms\/PageSeo\.astro";/);
  assert.match(layout, /<title>\{title\}<\/title>  <PageSeo \/>\n  <\/head>/);
  assert.match(layout, /<PageCode \/>\n  <\/body>/);
  assert.match(layout, /<body data-pagefind-ignore=\{gitupcmsSearchExcluded \? 'all' : undefined\}>/);
  assert.match(layout, /\nconst gitupcmsSearchExcluded = \(await gitupcmsPageSettings\(Astro\.routePattern, Astro\.currentLocale\)\)\.search\?\.exclude\n---/);
  assert.ok(!out.has("src/pages/index.astro"));
});

test("setupChanges leaves the layout's own SEO tags and adds the workflow once", () => {
  const layout = `---\nimport { SEO } from 'astro-seo'\n---\n<html><head><SEO title="x" /></head><body></body></html>\n`;
  const out = setupChanges(new Map([["src/layouts/Layout.astro", layout]]), { ".github/workflows/gitupcms-publish.yml": "wf" });
  const next = out.get("src/layouts/Layout.astro")!;
  assert.match(next, /import \{ SEO \} from 'astro-seo'/);
  assert.match(next, /<SEO title="x" \/>  <PageSeo \/>\n  <\/head>/);
  assert.equal(out.get(".github/workflows/gitupcms-publish.yml"), "wf");
  assert.ok(![...out.keys()].some((k) => k.startsWith("src/components/gitupcms/.github")));
  assert.ok(!setupChanges(new Map([[".github/workflows/gitupcms-publish.yml", "mine"]]), { ".github/workflows/gitupcms-publish.yml": "wf" }).has(".github/workflows/gitupcms-publish.yml"));
  // Integration added once.
  const config = "export default {\n  integrations: [],\n};\n";
  const once = setupChanges(new Map([["astro.config.mjs", config]]), {}).get("astro.config.mjs")!;
  assert.ok(!setupChanges(new Map([["astro.config.mjs", once]]), {}).has("astro.config.mjs"));
});

test("dedupeHead drops the layout's tags of each kind PageSeo writes, and the markers", () => {
  const start = `<meta name="gitupcms-seo" content="start">`;
  const end = `<meta name="gitupcms-seo" content="end">`;
  const theme = `<title>Theme</title><meta name="description" content="theme"><meta property="og:image" content="a.png"><meta property="og:image:alt" content="A"><meta property="og:image" content="b.png"><meta property="og:type" content="article"><script>const s = '<meta name="description" content="js">'</script><meta property="og:locale:alternate" content="de">`;
  const out = dedupeHead(`<html><head>${theme}${start}<title>CMS</title><meta name="description" content="cms"><meta name="robots" content="noindex">${end}<link rel="canonical" href="/a"></head><body><title>x</title></body></html>`);
  assert.equal(out, `<html><head><meta property="og:image" content="a.png"><meta property="og:image:alt" content="A"><meta property="og:image" content="b.png"><meta property="og:type" content="article"><script>const s = '<meta name="description" content="js">'</script><meta property="og:locale:alternate" content="de"><title>CMS</title><meta name="description" content="cms"><meta name="robots" content="noindex"><link rel="canonical" href="/a"></head><body><title>x</title></body></html>`);
  // A CMS share image replaces the whole gallery with its alt.
  const image = dedupeHead(`<head>${theme}${start}<meta property="og:image" content="cms.png">${end}</head>`);
  assert.equal(image.match(/og:image/g)!.length, 1);
  // Without PageSeo's markers nothing changes.
  assert.equal(dedupeHead(`<head>${theme}<title>2</title></head>`), `<head>${theme}<title>2</title></head>`);
  assert.equal(dedupeHead("<p>no head</p>"), "<p>no head</p>");
});

test("breadcrumbSchema adds BreadcrumbList for a visible breadcrumb that has none", () => {
  const nav = `<nav aria-label="breadcrumb"><ol><li><a href="/tr/">Ana sayfa</a></li><li aria-hidden="true"><svg><path/></svg></li><li><a href="/tr/blog/"><span>Blog &amp; Haber</span></a></li><li aria-hidden="true">/</li><li><span aria-current="page">Kahve &#39;si&#x27; &lt;b&gt;</span></li></ol></nav>`;
  const page = `<html><head></head><body>${nav}</body></html>`;
  const out = breadcrumbSchema(page, new URL("https://a.com/tr/blog/kahve/"));
  const json = out.match(/<script type="application\/ld\+json">(.*?)<\/script><\/head>/)![1];
  assert.ok(!json.includes("<"));
  assert.deepEqual(JSON.parse(json).itemListElement.map((i: any) => [i.position, i.name, i.item]), [
    [1, "Ana sayfa", "https://a.com/tr/"],
    [2, "Blog & Haber", "https://a.com/tr/blog/"],
    [3, "Kahve 'si' <b>", "https://a.com/tr/blog/kahve/"],
  ]);
  // The page's own schema, no breadcrumb, a breadcrumb in a script, or a lone crumb: unchanged.
  for (const same of [out, "<head></head><body></body>", `<head></head><script>'${nav}'</script>`, `<head></head><nav aria-label="Breadcrumb"><span>Tek</span></nav>`])
    assert.equal(breadcrumbSchema(same, new URL("https://a.com/")), same);
});

test("setupChanges wraps sitemap() options with the gitupcms filter", () => {
  const out = setupChanges(new Map([["astro.config.mjs", 'import sitemap from "@astrojs/sitemap";\nexport default {\n  integrations: [sitemap()],\n};\n']]), { "sitemap-filter.mjs": "f" });
  assert.match(out.get("astro.config.mjs")!, /import \{ withGitupcmsFilter \} from "\.\/src\/components\/gitupcms\/sitemap-filter\.mjs";\n[\s\S]*sitemap\(withGitupcmsFilter\(\)\)/);
  assert.equal(out.get("src/components/gitupcms/sitemap-filter.mjs"), "f");
  const options = setupChanges(new Map([["astro.config.mjs", "const opts = { i18n: {} };\nexport default { integrations: [sitemap({ filter: (p) => !p.includes(')') })] };\n"]]), {}).get("astro.config.mjs")!;
  assert.match(options, /sitemap\(withGitupcmsFilter\(\{ filter: \(p\) => !p\.includes\('\)'\) \}\)\)/);
  assert.match(setupChanges(new Map([["astro.config.mjs", "export default { integrations: [sitemap(opts)] };\n"]]), {}).get("astro.config.mjs")!, /sitemap\(withGitupcmsFilter\(opts\)\)/);
});

test("setupChanges marks every alternative <body> for site search", () => {
  const layout = "---\nconst { a } = Astro.props;\n---\n<html><head></head>{a ? <body class=\"x\"><slot /></body> : <body><slot /></body>}</html>\n";
  const next = setupChanges(new Map([["src/layouts/L.astro", layout]]), {}).get("src/layouts/L.astro")!;
  assert.equal(next.match(/<body data-pagefind-ignore=\{gitupcmsSearchExcluded \? 'all' : undefined\}/g)!.length, 2);
});
