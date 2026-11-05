import { test } from "node:test";
import assert from "node:assert/strict";
import { materialize, relocate } from "./menulocations.ts";

const a = { label: "A", href: "/a/" };
const b = { label: "B", href: "/b/" };

test("materialize: copies the picked menu into its location key, empties unassigned ones", () => {
  assert.deepEqual(materialize({ header: [a], footer: [a], main: [b] }, { header: { menu: "main" }, footer: { menu: "" } }), { header: [b], footer: [], main: [b] });
});

test("relocate: a location's own menu moves to a new key before the location shows another", () => {
  const { files, locs } = relocate([{ header: [a], footer: [b], main: [b] }, { header: [b] }], {}, { header: { menu: "main" }, footer: { menu: "header" } });
  assert.deepEqual(locs, { header: { menu: "main" }, footer: { menu: "header-menu" } });
  assert.deepEqual(files, [
    { header: [b], footer: [a], main: [b], "header-menu": [a], "footer-menu": [b] },
    { header: [b], "header-menu": [b], footer: [b] },
  ]);
});

test("relocate: unchanged locations keep their menus", () => {
  const { files } = relocate([{ header: [a], footer: [b] }], { header: { menu: "header" } }, { header: { menu: "header" }, footer: { menu: "footer" } });
  assert.deepEqual(files, [{ header: [a], footer: [b] }]);
});

test("materialize: a language without the picked menu keeps the location's links", () => {
  assert.deepEqual(materialize({ header: [a] }, { header: { menu: "main" } }), { header: [a] });
});
