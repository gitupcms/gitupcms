import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAllSuggestions, parseChips, parseSubServices } from "./suggestions.ts";

const empty = { fields: [], names: [], services: [], descriptions: [] };

test("suggestions: a fenced JSON object is read, lists trimmed and deduplicated", () => {
  const reply = '```json\n{"fields":["Laptop repair"," Laptop repair ","PC service"],"names":["FixIt"],"services":["Screen swap"],"descriptions":["{name} fixes laptops."]}\n```';
  assert.deepEqual(parseAllSuggestions(reply), { fields: ["Laptop repair", "PC service"], names: ["FixIt"], services: ["Screen swap"], descriptions: ["{name} fixes laptops."] });
});

test("suggestions: missing or broken lists are empty, others kept", () => {
  assert.deepEqual(parseAllSuggestions('{"fields":"Laptop repair","names":[1,null,"A",""],"services":["S"]}'), { fields: [], names: ["A"], services: ["S"], descriptions: [] });
});

test("suggestions: no JSON object at all is all empty", () => {
  assert.deepEqual(parseAllSuggestions("Sorry, I cannot help."), empty);
  assert.deepEqual(parseAllSuggestions('["a","b"]'), empty);
  assert.deepEqual(parseAllSuggestions("null"), empty);
});

test("suggestions: lists are capped", () => {
  const many = Array.from({ length: 20 }, (_, i) => `x${i}`);
  const got = parseAllSuggestions(JSON.stringify({ fields: many, names: many, services: many, descriptions: many }));
  assert.deepEqual([got.fields.length, got.names.length, got.services.length, got.descriptions.length], [4, 5, 12, 3]);
});

test("sub-services are read wrapped or bare, deduped, capped at 8, and broken JSON gives nothing", () => {
  const many = Array.from({ length: 10 }, (_, i) => `s${i}`);
  assert.deepEqual(parseSubServices('```json\n{"subServices":{" Plumbing ":["Leaks"," Leaks",1,""],"Empty":[]}}\n```'), { Plumbing: ["Leaks"] });
  assert.deepEqual(parseSubServices(JSON.stringify({ Heating: many })), { Heating: many.slice(0, 8) });
  assert.deepEqual(parseSubServices("not json"), {});
  assert.deepEqual(parseSubServices("[1,2]"), {});
});

test("editor ideas: short ones with a request, one per label, never a slash command; a bad reply gives none", () => {
  const reply = 'Here:\n```json\n[{"label":" Randevu formu ekle ","prompt":"İletişim bölümüne form ekle."},{"label":"randevu formu ekle","prompt":"x"},{"label":"Sil","prompt":"/delete"},{"label":"Boş"},{"label":"' + "u".repeat(41) + '","prompt":"x"}]\n```';
  assert.deepEqual(parseChips(reply), [{ label: "Randevu formu ekle", prompt: "İletişim bölümüne form ekle." }]);
  assert.deepEqual(parseChips("sorry"), []);
  assert.equal(parseChips(JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ label: `a${i}`, prompt: "b" })))).length, 6);
});
