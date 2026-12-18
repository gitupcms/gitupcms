import { test } from "node:test";
import assert from "node:assert/strict";

const { changedFiles, isRewritable, mergeSettings, parseRewrite, placeBusiness, rewriteBranch, siteLocales } = await import("./rewrite.ts");

test("the request needs a name and what the business does; text is capped", () => {
  assert.ok("error" in parseRewrite({ business: { name: "Soğuk Servis" } }));
  assert.ok("error" in parseRewrite({ business: { field: "Buzdolabı tamiri" } }));
  assert.ok("error" in parseRewrite(null));
  const r = parseRewrite({ business: { name: " Soğuk Servis ", field: "Buzdolabı tamiri", services: ["Gaz dolumu", 5, ""], description: "x".repeat(2000) }, country: "TR" });
  assert.ok(!("error" in r));
  assert.equal(r.place.title, "Soğuk Servis");
  assert.deepEqual(r.place.services, ["Gaz dolumu"]);
  assert.equal(r.place.description?.length, 1000);
  assert.equal(r.country, "tr");
  assert.equal((parseRewrite({ business: { name: "A", services: "Tamir, Bakım" }, country: "türkiye" }) as { country: string }).country, "");
  const b = placeBusiness(r.place);
  assert.equal(b.manual, true);
  assert.deepEqual(b.userReviews, []);
});

test("settings take the business's details; skipped ones keep the site's", () => {
  const { place } = parseRewrite({ business: { name: "Soğuk Servis", field: "Buzdolabı tamiri", phone: "0532 111 22 33" } }) as any;
  const current = { brand: "Usta Tesisat", phone: "0216 000", whatsapp: "90216000", email: "usta@example.com", address: "Kadıköy", logo: { src: "x" } };
  assert.deepEqual(mergeSettings(current, place, "tr"), { ...current, brand: "Soğuk Servis", phone: "0532 111 22 33", whatsapp: "905321112233" });
  // Keys the site has no text value for are not added.
  assert.deepEqual(mergeSettings({ brand: "x" }, place, "tr"), { brand: "Soğuk Servis" });
});

test("languages: astro's i18n, else the site's text files, else English", () => {
  assert.deepEqual(siteLocales(["tr", "en"], []), ["tr", "en"]);
  assert.deepEqual(siteLocales(undefined, ["src/content/site/tr.json", "src/content/settings/site.json", "src/content/site/x/y.json"]), ["tr"]);
  assert.deepEqual(siteLocales([], []), ["en"]);
});

test("only content texts are read; only changed or new files are committed", () => {
  assert.ok(isRewritable("src/content/services/tr/a.md"));
  assert.ok(isRewritable("src/content/settings/site.json"));
  assert.ok(!isRewritable("src/content/blog/img.png"));
  assert.ok(!isRewritable("src/pages/index.astro"));
  const before = new Map<string, string | null>([["a.md", "old"], ["b.md", "same"], ["c.png", null]]);
  const after = new Map([["b.md", "same"], ["a.md", "new"], ["d.md", "added"]]);
  assert.deepEqual(changedFiles(before, after), ["a.md", "d.md"]);
});

test("each rewrite gets its own review branch", () => {
  assert.equal(rewriteBranch("Soğuk Servis", 36), "gitupcms/rewrite/soguk-servis-10");
  assert.match(rewriteBranch("!!!"), /^gitupcms\/rewrite\/site-[0-9a-z]+$/);
});
