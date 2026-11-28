import { test } from "node:test";
import assert from "node:assert/strict";
import { matchRoute } from "./route.ts";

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
