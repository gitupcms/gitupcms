import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAllSuggestions } from "./suggestions.ts";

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
