import { strict as assert } from "node:assert";
import { test } from "node:test";
import { citiesOf, statesOf } from "./places.ts";

test("statesOf and citiesOf read the countries-states-cities data", async () => {
  const tr = await statesOf("tr");
  assert.equal(tr?.length, 81);
  assert.ok(tr?.some((s) => s.code === "34"));
  const istanbul = await citiesOf("TR", "34");
  assert.ok(istanbul && istanbul.length > 0 && istanbul.includes("Kadıköy"));
  assert.deepEqual(istanbul, [...new Set(istanbul)].sort((a, b) => a.localeCompare(b)));
  assert.ok(((await citiesOf("US", "TX")) ?? []).length > 0);
});

test("London's boroughs are the places of London, not states of Great Britain", async () => {
  const gb = (await statesOf("GB")) ?? [];
  assert.ok(gb.some((s) => s.code === "LND"));
  assert.ok(!gb.some((s) => s.name === "Camden"));
  assert.ok(!gb.some((s) => ["England", "Scotland", "Wales", "Northern Ireland"].includes(s.name)));
  assert.ok(gb.some((s) => s.name === "Belfast") && gb.some((s) => s.name === "Glasgow"));
  const london = (await citiesOf("GB", "LND")) ?? [];
  assert.equal(london.length, 33);
  assert.ok(["City of London", "Camden", "Westminster", "Hackney"].every((n) => london.includes(n)));
});

test("UK areas the data leaves empty get their GeoNames places", async () => {
  const liverpool = (await citiesOf("GB", "LIV")) ?? [];
  assert.ok(liverpool.length > 20 && ["Anfield", "Everton", "Toxteth"].some((n) => liverpool.includes(n)));
});

test("statesOf and citiesOf return null for codes that are not ours", async () => {
  assert.equal(await statesOf("XX"), null);
  assert.equal(await statesOf("OTHER"), null);
  assert.equal(await citiesOf("TR", "999"), null);
  assert.equal(await citiesOf("XX", "34"), null);
});
