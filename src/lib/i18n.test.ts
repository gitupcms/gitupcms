import assert from "node:assert/strict";
import test from "node:test";
import { isLang, langFromCookie, LANGS, translator } from "./i18n.ts";

test("isLang accepts only the panel's language codes", () => {
  for (const code of Object.keys(LANGS)) assert.equal(isLang(code), true);
  for (const value of ["xx", "EN", "", "toString", "constructor", "__proto__", undefined, null, 1, { en: 1 }]) assert.equal(isLang(value), false, String(value));
});

test("a cookie naming an Object.prototype key falls back to English instead of crashing the translator", () => {
  for (const name of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
    const lang = langFromCookie(`lang=${name}`);
    assert.equal(lang, "en");
    assert.doesNotThrow(() => translator(lang)("redirects.err.self", { from: "/a" }));
  }
});

test("langFromCookie reads the lang cookie anywhere in the header", () => {
  assert.equal(langFromCookie("lang=tr"), "tr");
  assert.equal(langFromCookie("a=1; lang=de; b=2"), "de");
  assert.equal(langFromCookie("a=1;lang=fr"), "fr");
  assert.equal(langFromCookie("a=1;   lang=es"), "es");
  // Another cookie that merely ends in "lang" is not it.
  assert.equal(langFromCookie("xlang=tr"), "en");
  assert.equal(langFromCookie("a=1; mylang=tr; lang=it"), "it");
  assert.equal(langFromCookie("lang=xx"), "en");
  assert.equal(langFromCookie("lang="), "en");
  assert.equal(langFromCookie(""), "en");
  assert.equal(langFromCookie(null), "en");
});

test("translator fills {placeholders} and leaves unknown ones as written", () => {
  const en = translator("en");
  const tr = translator("tr");
  assert.equal(en("redirects.err.self", { from: "/a" }), '"/a" redirects to itself.');
  assert.notEqual(tr("redirects.err.self", { from: "/a" }), en("redirects.err.self", { from: "/a" }));
  assert.match(tr("redirects.err.self", { from: "/a" }), /\/a/);
  assert.equal(en("redirects.err.self"), '"{from}" redirects to itself.');
  assert.equal(en("redirects.err.self", { other: 1 }), '"{from}" redirects to itself.');
  assert.equal(en("redirects.err.self", { from: 0 }), '"0" redirects to itself.');
  assert.equal(en("redirects.err.status", { status: 410, list: "301, 302" }), "410 is not a redirect status Astro supports (301, 302).");
});
