import { test } from "node:test";
import assert from "node:assert/strict";
import { editAstroConfig } from "./configedit.ts";
import { applyI18nKit, checkLocale, hasLocaleSiblings, localeSiblings, supportsKit } from "./i18nkit.ts";

test("applyI18nKit adds hreflang, dynamic lang and the switcher", () => {
  const layout = `---\nconst { title } = Astro.props;\n---\n<html lang="tr">\n  <head>\n    <title>{title}</title>\n  </head>\n</html>\n`;
  const header = `<header>{/* wuppycms:language-switcher */}<span class="text-xs uppercase">TR</span>{/* /wuppycms:language-switcher */}</header>\n`;
  const own = `<html lang="en"><head><link rel="alternate" hreflang="de" href="/de/" /></head></html>`;
  const r = applyI18nKit(new Map([["src/layouts/Base.astro", layout], ["src/components/Header.astro", header], ["src/layouts/Own.astro", own]]));
  const base = r.changes.get("src/layouts/Base.astro")!;
  assert.match(base, /import Hreflang from "\.\.\/components\/i18n\/Hreflang\.astro";/);
  assert.match(base, / {4}<Hreflang \/>\n {2}<\/head>/);
  assert.match(base, /<html lang=\{Astro\.currentLocale \?\? "tr"\}>/);
  const h = r.changes.get("src/components/Header.astro")!;
  assert.match(h, /^---\nimport LanguageSwitcher from "\.\/i18n\/LanguageSwitcher\.astro";\n---/);
  assert.match(h, /<LanguageSwitcher class="text-xs uppercase" \/>/);
  // Own hreflang stays alone; only lang becomes dynamic.
  assert.doesNotMatch(r.changes.get("src/layouts/Own.astro")!, /Hreflang \/>/);
  assert.ok(r.ownHreflang && r.switcher === 1 && r.layouts === 2);
  assert.ok(r.changes.has("src/components/i18n/LanguageSwitcher.astro") && r.changes.has("src/components/i18n/Hreflang.astro"));
});

test("checkLocale and supportsKit", () => {
  assert.equal(checkLocale("pt_BR").code, "pt-br");
  assert.equal(checkLocale("zh-Hant").code, "zh-hant");
  assert.match(checkLocale("jp").error!, /"ja"/);
  assert.ok(checkLocale("english").error);
  assert.ok(supportsKit(`{"dependencies":{"astro":"^5.7.0"}}`));
  assert.ok(!supportsKit(`{"dependencies":{"astro":"^4.16.0"}}`));
});

test("fallbackToDefault routes other locales to the default", () => {
  const out = editAstroConfig(`export default defineConfig({});\n`, { i18n: { locales: ["en", "de", "fr"], defaultLocale: "en", prefixDefaultLocale: false }, fallbackToDefault: true });
  assert.match(out, /fallback: \{\s*de: "en",\s*fr: "en"\s*\}/);
});

test("the multilingual starter ships the current kit and content for every locale it lists", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const { readAstroConfig } = await import("./configedit.ts");
  const app = "apps/astro-tailwind-business-starter";
  for (const f of readdirSync("kit/i18n")) assert.equal(readFileSync(`${app}/src/components/i18n/${f}`, "utf8"), readFileSync(`kit/i18n/${f}`, "utf8"), `${f} differs from kit/i18n`);
  const { i18n } = readAstroConfig(readFileSync(`${app}/astro.config.mjs`, "utf8"));
  assert.equal(i18n?.locales.length, 25);
  assert.equal(i18n?.defaultLocale, "en");
  const slugs = (c: string, l: string) => readdirSync(`${app}/src/content/${c}/${l}`).sort().join();
  for (const l of i18n!.locales) {
    assert.ok(checkLocale(l).code === l, l);
    readFileSync(`${app}/src/content/site/${l}.json`);
    for (const c of ["services", "posts"]) assert.equal(slugs(c, l), slugs(c, "en"), `${c}/${l}`);
  }
});

test("detectLocales reads Astro's locale folders", async () => {
  const { detectLocales } = await import("./i18nkit.ts");
  // Default at the root, others in folders (prefixDefaultLocale: false).
  assert.deepEqual(detectLocales(["src/pages/index.astro", "src/pages/about.astro", "src/pages/de/index.astro", "src/pages/fr/about.astro", "src/pages/blog/[slug].astro"]), { locales: ["en", "de", "fr"], defaultLocale: "en", prefixDefaultLocale: false });
  // Every locale in a folder, content collections too.
  assert.deepEqual(detectLocales(["src/pages/index.astro", "src/pages/tr/index.astro", "src/content/blog/en/a.md", "src/content/blog/tr/a.md"]), { locales: ["en", "tr"], defaultLocale: "en", prefixDefaultLocale: true });
  // Not languages: two-letter folders that aren't, and files named like a locale.
  assert.equal(detectLocales(["src/pages/blog/index.astro", "src/pages/zz/index.astro", "src/content/site/en.json", "src/pages/api/x.ts"]), null);
});

test("localeSiblings finds the same file in other languages", () => {
  const paths = ["src/content/site/en.json", "src/content/site/tr.json", "src/content/site/de.json", "src/content/blog/en/a.md", "src/content/blog/de/a.md", "src/content/blog/de/b.md", "src/pages/index.astro"];
  assert.deepEqual(localeSiblings(paths, "src/content/site/en.json"), { locale: "en", siblings: [{ path: "src/content/site/tr.json", locale: "tr" }, { path: "src/content/site/de.json", locale: "de" }] });
  assert.deepEqual(localeSiblings(paths, "src/content/blog/en/a.md")?.siblings, [{ path: "src/content/blog/de/a.md", locale: "de" }]);
  assert.equal(localeSiblings(paths, "src/pages/index.astro"), null);
  assert.equal(hasLocaleSiblings(paths), true);
  assert.equal(hasLocaleSiblings(["src/content/blog/en/a.md", "src/pages/index.astro"]), false);
});
