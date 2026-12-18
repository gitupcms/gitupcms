import assert from "node:assert/strict";
import { test } from "node:test";
import en from "./en.ts";
import de from "./de.ts";
import fr from "./fr.ts";
import es from "./es.ts";
import pt from "./pt.ts";
import it from "./it.ts";
import tr from "./tr.ts";

const others: Record<string, Record<string, string>> = { de, fr, es, pt, it, tr };
const english = en as Record<string, string>;
const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

for (const [lang, dict] of Object.entries(others)) {
  test(`${lang}: has exactly the English keys`, () => {
    const missing = Object.keys(english).filter((k) => !(k in dict));
    const extra = Object.keys(dict).filter((k) => !(k in english));
    assert.deepEqual({ missing, extra }, { missing: [], extra: [] });
  });

  test(`${lang}: no empty value, same {placeholders} as English`, () => {
    const empty = Object.keys(dict).filter((k) => !dict[k].trim());
    const slotMismatch = Object.keys(english).filter((k) => k in dict && slots(english[k]) !== slots(dict[k]));
    assert.deepEqual({ empty, slotMismatch }, { empty: [], slotMismatch: [] });
  });

  test(`${lang}: sentences are translated, not copied from English`, () => {
    // A long value with spaces that equals the English one is almost surely an untranslated string.
    const copied = Object.keys(english).filter((k) => k in dict && dict[k] === english[k] && english[k].length > 30 && english[k].includes(" "));
    assert.deepEqual(copied, [], `untranslated in ${lang}`);
  });
}
