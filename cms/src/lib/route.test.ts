import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalFile, canonicalUrl, matchRoute, sectionPaths } from "./route.ts";

const p = (...names: string[]) => names.map((n) => `src/pages/${n}`);

test("language-prefixed site: every page resolves to its own file, not the home page", () => {
  const files = p("404.astro", "[...locale]/about.astro", "[...locale]/blog/[slug].astro", "[...locale]/blog/index.astro", "[...locale]/index.astro", "[...locale]/services/[slug].astro");
  const at = (path: string) => matchRoute(files, path)?.slice("src/pages/".length) ?? null;
  assert.equal(at("/"), "[...locale]/index.astro");
  assert.equal(at("/en/"), "[...locale]/index.astro");
  assert.equal(at("/about"), "[...locale]/about.astro");
  assert.equal(at("/pt-br/about/?x=1#a"), "[...locale]/about.astro");
  assert.equal(at("/blog/"), "[...locale]/blog/index.astro");
  assert.equal(at("/blog/five-questions/"), "[...locale]/blog/[slug].astro");
  assert.equal(at("/en/blog/welcome"), "[...locale]/blog/[slug].astro");
  assert.equal(at("/blog/about"), "[...locale]/blog/[slug].astro");
  assert.equal(at("/services/delivery"), "[...locale]/services/[slug].astro");
  assert.equal(at("/boyle-sayfa-yok"), null);
});

test("plain sites: static beats dynamic beats catch-all", () => {
  const files = p("index.astro", "about.md", "[page].astro", "[...slug].astro", "docs/[...path].astro");
  const at = (path: string) => matchRoute(files, path)?.slice("src/pages/".length) ?? null;
  assert.equal(at("/"), "index.astro");
  assert.equal(at("/about/"), "about.md");
  assert.equal(at("/pricing"), "[page].astro");
  assert.equal(at("/a/b/c"), "[...slug].astro");
  assert.equal(at("/docs/a/b"), "docs/[...path].astro");
  assert.equal(at("/docs"), "docs/[...path].astro");
});

test("translated sections (src/content/paths.json) resolve to their [section] page files", () => {
  const paths = sectionPaths({ tr: { services: "hizmetler", about: "hakkimizda", "international-patients": "uluslararasi-hastalar", blog: "blog" }, de: { services: "leistungen" }, bad: "x", it: { about: 1 } });
  assert.deepEqual(paths.it, {});
  assert.equal(paths.bad, undefined);
  const files = p("404.astro", "[...locale]/index.astro", "[...locale]/[about].astro", "[...locale]/[international_patients].astro", "[...locale]/[services]/index.astro", "[...locale]/[services]/[slug].astro", "[...locale]/[blog]/[slug].astro");
  const at = (path: string) => matchRoute(files, path, paths)?.slice("src/pages/".length) ?? null;
  assert.equal(at("/"), "[...locale]/index.astro");
  assert.equal(at("/tr/"), "[...locale]/index.astro");
  assert.equal(at("/about/"), "[...locale]/[about].astro");
  assert.equal(at("/tr/hakkimizda/"), "[...locale]/[about].astro");
  assert.equal(at("/tr/uluslararasi-hastalar"), "[...locale]/[international_patients].astro");
  assert.equal(at("/international-patients/"), "[...locale]/[international_patients].astro");
  assert.equal(at("/tr/hizmetler/"), "[...locale]/[services]/index.astro");
  assert.equal(at("/tr/hizmetler/consulting/?x#y"), "[...locale]/[services]/[slug].astro");
  assert.equal(at("/de/leistungen/consulting/"), "[...locale]/[services]/[slug].astro");
  assert.equal(at("/ja/services/consulting/"), "[...locale]/[services]/[slug].astro");
  assert.equal(at("/tr/blog/welcome/"), "[...locale]/[blog]/[slug].astro");
  assert.equal(at("/de/hizmetler/"), null);
});

test("canonicalUrl and canonicalFile put translated sections back in English", () => {
  const paths = { tr: { services: "hizmetler" }, de: { services: "leistungen" } };
  assert.equal(canonicalUrl("/tr/hizmetler/a/", paths), "/tr/services/a/");
  assert.equal(canonicalUrl("/hizmetler/a", paths), "/services/a");
  assert.equal(canonicalUrl("/tr/", paths), "/tr/");
  assert.equal(canonicalUrl("/", paths), "/");
  assert.equal(canonicalUrl("/constructor/x", paths), "/constructor/x");
  assert.equal(canonicalUrl("/tr/hizmetler", {}), "/tr/hizmetler");
  assert.equal(canonicalFile("src/pages/[...locale]/[services]/[slug].astro", paths), "src/pages/[...locale]/services/[slug].astro");
  assert.equal(canonicalFile("src/pages/[...locale]/[services]/[slug].astro"), "src/pages/[...locale]/[services]/[slug].astro");
});
