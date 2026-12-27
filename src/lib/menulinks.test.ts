import { test } from "node:test";
import assert from "node:assert/strict";
import { collectionRoute, entryLink, isEntryRoute, isPage, pageLanguages, pageLinks, pageName, pageUrl } from "./menulinks.ts";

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
  assert.deepEqual(pageLanguages("src/pages/[...locale]/services/[slug].astro", i18n, { tr: { services: "hizmetler" }, constructor: {} }), [{ code: "en", default: true, url: "/services/[slug]/" }, { code: "tr", default: false, url: "/tr/hizmetler/[slug]/" }]);
});

test("isPage and pageUrl: whole paths only, `_` anywhere in the folder tree, a language parameter only when it is the whole segment", () => {
  assert.equal(isPage("src/pages/about.astro"), true);
  assert.equal(isPage("x/src/pages/about.astro"), false);
  assert.equal(isPage("src/pages/about.astro.bak"), false);
  assert.equal(isPage("src/pages/blog/sub/_x.astro"), false);
  assert.equal(pageUrl("src/pages/[lang]x/a.astro"), "/[lang]x/a/");
  assert.equal(pageUrl("src/pages/index/about.astro"), "/index/about/");
  assert.equal(pageUrl("src/pages/docs/src/pages/x.astro"), "/docs/src/pages/x/");
  assert.equal(pageUrl("src/pages/[...locale]/index.astro"), "/");
});

test("pageName: the last plain segment, or Home", () => {
  assert.equal(pageName("src/pages/[...locale]/about-us.astro"), "About us");
  assert.equal(pageName("src/pages/our--team_page.md"), "Our team page");
  assert.equal(pageName("src/pages/docs/guides/setup.astro"), "Setup");
  assert.equal(pageName("src/pages/blog/[slug].astro"), "Blog");
  assert.equal(pageName("src/pages/[...locale]/index.astro"), "Home");
});

test("pageLinks: shorter paths first, then by name; only the site's own 404/500 are left out", () => {
  assert.deepEqual(
    pageLinks(["src/pages/ab/c.astro", "src/pages/a/z.astro", "src/pages/zeta.astro", "src/pages/alpha.astro", "src/pages/index.astro", "src/pages/blog/404.astro", "src/pages/4040.astro", "src/pages/40/4.astro", "src/pages/500.md"]).map((l) => l.href),
    ["/", "/4040/", "/alpha/", "/zeta/", "/40/4/", "/a/z/", "/ab/c/", "/blog/404/"],
  );
});

test("entryLink drops only a final /index", () => {
  assert.deepEqual(entryLink("src/pages/blog/[slug].astro", "blog/indexing.md", undefined), { label: "Indexing", href: "/blog/blog/indexing/" });
  assert.deepEqual(entryLink("src/pages/blog/[slug].astro", "xx/post.md", "  "), { label: "Post", href: "/blog/xx/post/" });
});

test("menulinks edge cases: one language, entry route shapes, entry slugs", () => {
  // One language still has its own words for the sections.
  assert.deepEqual(pageLanguages("src/pages/[...locale]/contact.astro", { locales: ["tr"], defaultLocale: "tr", prefixDefaultLocale: false }, { tr: { contact: "iletisim" } }), [{ code: "tr", default: true, url: "/iletisim/" }]);
  assert.equal(pageUrl("src/pages/x[lang]/a.astro"), "/x[lang]/a/");
  assert.equal(pageUrl("src/pages/guide.mdx"), "/guide/");
  assert.equal(isEntryRoute("src/components/[slug].astro"), false);
  assert.equal(isEntryRoute("src/pages/blog/[slug]x.astro"), false);
  assert.equal(isEntryRoute("src/pages/blog/x[slug].astro"), false);
  assert.equal(isEntryRoute("src/pages/a/b/[slug].astro"), true);
  assert.equal(isEntryRoute("src/pages/blog/[cat]/[slug].astro"), false);
  assert.deepEqual(entryLink("src/pages/docs/blog/[slug].astro", "v1.2/post.md", 5), { label: "Post", href: "/docs/blog/v1.2/post/" });
  assert.deepEqual(entryLink("src/pages/blog/[...slug].astro", "tr/guides/setup/deep.md", ""), { label: "Deep", href: "/blog/guides/setup/deep/", locale: "tr" });
});

test("a collection's route is its own page, not one that only lists it", () => {
  const route = (path: string, source: string) => ({ route: `src/pages/[...locale]/${path}/[slug].astro`, source });
  const routes = [
    route("blog", `export const getStaticPaths = () => entryPaths("posts");\n${" ".repeat(700)}entries("news")`),
    route("locations", `export const getStaticPaths = () => entryPaths("locations"); entries("services")`),
    route("services", `export const getStaticPaths = () => entryPaths("services"); entries("locations")`),
    route("haberler", `export const getStaticPaths = () => entryPaths("news");`),
  ];
  assert.deepEqual(["services", "locations", "posts", "news", "team"].map((c) => collectionRoute(routes, c)?.route.split("/").at(-2)), ["services", "locations", "blog", "haberler", undefined]);
});
