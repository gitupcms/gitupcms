import assert from "node:assert/strict";
import { test } from "node:test";
import { certainty, entryAddress, fixLinks, pageAddresses, type Site, isMissing } from "./pagelinks.ts";
import { canonicalFile } from "./route.ts";

const paths = { tr: { services: "hizmetler", contact: "iletisim", blog: "blog" } };
const routes = ["index", "[contact]", "[services]/index", "[services]/[slug]", "[blog]/[slug]", "tags/[tag]"].map((p) => `src/pages/[...locale]/${p}.astro`);
const entries = [["en/mats.md", "mat-shampooing"], ["tr/mats.md", "paspas-yikama"], ["en/wax.md", undefined]] as const;
const siteWith = (prefixDefaultLocale: boolean): Site => {
  const i18n = { locales: ["en", "tr"], defaultLocale: "tr", prefixDefaultLocale };
  const services = routes[3];
  return {
    addresses: [...routes.flatMap((r) => pageAddresses(canonicalFile(r, paths), i18n, paths)), ...entries.map(([f, s]) => entryAddress(canonicalFile(services, paths), f, s, i18n, paths))],
    locales: i18n.locales,
    defaultLocale: "tr",
    certain: certainty(routes, new Set([services, routes[4]]), paths, `redirects: { "/eski": "/" }`),
  };
};
const site = siteWith(false);
const fix = (md: string, locale = "tr", before = "", s = site) => fixLinks(md, before, locale, s).apply(md);

test("addresses: each language's own section, slug and prefix", () => {
  assert.deepEqual(site.addresses.map((a) => a.url), ["/en/", "/", "/en/contact/", "/iletisim/", "/en/services/", "/hizmetler/", "/en/services/mat-shampooing/", "/hizmetler/paspas-yikama/", "/en/services/wax/"]);
});

test("links: the default language's needless prefix goes (the /tr/ links of a new post)", () => {
  assert.equal(fix("[a](/tr/hizmetler/paspas-yikama/) [b](/tr/iletisim/) [c](/tr/)"), "[a](/hizmetler/paspas-yikama/) [b](/iletisim/) [c](/)");
});

test("links: a missing prefix, English words and file names become the reader's address", () => {
  assert.equal(fix("[a](/services/mats/#x) [b](/contact)"), "[a](/hizmetler/paspas-yikama/#x) [b](/iletisim/)");
  assert.equal(fix("[a](/en/services/mats/)", "en"), "[a](/en/services/mat-shampooing/)");
  assert.equal(fix("[a](/hizmetler/paspas-yikama/) [b](/iletisim/)", "tr", "", siteWith(true)), "[a](/tr/hizmetler/paspas-yikama/) [b](/tr/iletisim/)");
});

test("links: right ones, files, redirects, images, other sites and pages we can't list stay", () => {
  const md = '[a](/hizmetler/paspas-yikama) [b](/en/contact/) [c](/fiyat.pdf) [d](/eski/) ![e](/img/a.webp) [f](//x.com/a) [g](https://x.com/tr/) [h](/tags/wax/) <a href="/iletisim/">i</a>';
  assert.equal(fix(md), md);
});

test("links: one to a page the site doesn't have keeps its text only, unless it was there before", () => {
  const md = "Bak: [cam filmi](/hizmetler/cam-filmi/).";
  assert.equal(fix(md), "Bak: cam filmi.");
  assert.deepEqual(fixLinks(md, "", "tr", site).dead, ["/hizmetler/cam-filmi/"]);
  assert.equal(fix(md, "tr", md), md);
  // Not translated to Turkish: no Turkish page to send the reader to.
  assert.equal(fix("[wax](/tr/hizmetler/wax/)"), "wax");
});

test("a page is missing only when it is not listed and its route is certain", () => {
  const site = { addresses: [{ url: "/about/", id: "/about", locale: null }], locales: [], defaultLocale: null, certain: (p: string) => !p.startsWith("/tags/") };
  assert.deepEqual(["/about", "/gone/", "/tags/x/"].map((p) => isMissing(p, site)), [false, true, false]);
});

test("a site in one language: its own section words, and English ones an AI wrote are corrected", () => {
  const i18n = { locales: ["tr"], defaultLocale: "tr", prefixDefaultLocale: false };
  const one: Site = {
    addresses: [...routes.flatMap((r) => pageAddresses(canonicalFile(r, paths), i18n, paths)), entryAddress(canonicalFile(routes[3], paths), "tr/mats.md", "paspas-yikama", i18n, paths)],
    locales: ["tr"],
    defaultLocale: "tr",
    certain: certainty(routes, new Set([routes[3]]), paths, ""),
  };
  assert.deepEqual(one.addresses.map((a) => a.url), ["/", "/iletisim/", "/hizmetler/", "/hizmetler/paspas-yikama/"]);
  const md = "[a](/services/paspas-yikama/) [b](/contact/) [c](/services/none/)";
  assert.equal(fixLinks(md, "", "tr", one).correct(md), "[a](/hizmetler/paspas-yikama/) [b](/iletisim/) [c](/services/none/)");
});
