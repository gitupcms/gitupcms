import { test } from "node:test";
import assert from "node:assert/strict";
import { entryLink, isEntryRoute, pageLanguages, pageLinks } from "./menulinks.ts";

test("pageLinks: static pages, also under a language folder", () => {
  assert.deepEqual(
    pageLinks(["src/pages/[...locale]/index.astro", "src/pages/[...locale]/about.astro", "src/pages/[...locale]/blog/index.astro", "src/pages/[...locale]/blog/[slug].astro", "src/pages/404.astro", "src/pages/_draft.astro", "src/pages/about.astro", "src/pages/[...locale]/our-team.md", "src/components/X.astro"]),
    [
      { label: "Home", href: "/" },
      { label: "About", href: "/about/" },
      { label: "Blog", href: "/blog/" },
      { label: "Our team", href: "/our-team/" },
    ],
  );
});

test("entry routes and links", () => {
  assert.equal(isEntryRoute("src/pages/[...locale]/blog/[slug].astro"), true);
  assert.equal(isEntryRoute("src/pages/blog/[...slug].astro"), true);
  assert.equal(isEntryRoute("src/pages/[cat]/[slug].astro"), false);
  assert.equal(isEntryRoute("src/pages/blog/index.astro"), false);
  assert.deepEqual(entryLink("src/pages/[...locale]/blog/[slug].astro", "tr/welcome.md", "Hoş geldin"), { label: "Hoş geldin", href: "/blog/welcome/", locale: "tr" });
  assert.deepEqual(entryLink("src/pages/blog/[...slug].astro", "guides/setup/index.mdx", ""), { label: "Setup", href: "/blog/guides/setup/" });
});

test("pageLanguages prefixes the default language only with prefixDefaultLocale", () => {
  const i18n = { locales: ["en", "tr"], defaultLocale: "en", prefixDefaultLocale: false };
  assert.deepEqual(pageLanguages("src/pages/[...locale]/about.astro", i18n), [{ code: "en", default: true, url: "/about/" }, { code: "tr", default: false, url: "/tr/about/" }]);
  assert.equal(pageLanguages("src/pages/[lang]/index.astro", { ...i18n, prefixDefaultLocale: true })[0].url, "/en/");
  assert.deepEqual(pageLanguages("src/pages/about.astro", i18n), []);
  assert.deepEqual(pageLanguages("src/pages/[...locale]/about.astro", null), []);
});
