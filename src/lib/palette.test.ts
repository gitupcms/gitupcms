import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { cleanPalette, hasPalette, whiteContrast, paletteCss, parsePalettes, typedPalette } from "./palette.ts";

test("palettes from the AI: bad ones drop, colours get dark enough for white text", () => {
  const list = parsePalettes('```json\n[{"name":"Altın","note":"sıcak","main":"#1a2b4c","accent":"#f5c518"},{"name":"Kötü","main":"red","accent":"#fff"}]\n```');
  assert.equal(list.length, 1);
  assert.equal(list[0].main, "#1a2b4c");
  assert.ok(whiteContrast(list[0].accent) >= 4.5);
  assert.deepEqual(parsePalettes("sorry"), []);
});

test("a palette is hex only, so nothing else reaches the site's CSS", () => {
  assert.equal(cleanPalette({ name: "x", main: "#000000;} body{", accent: "#112233" }), null);
  assert.equal(typedPalette("lacivert"), null);
  assert.equal(typedPalette("#102030 ve #804000")?.accent, "#804000");
});

test("every variable a palette sets exists in the template's CSS, and its layout loads palette.css", () => {
  for (const id of ["repair-services-starter", "dental-clinic-starter", "astro-tailwind-business-starter", "startup-template"]) {
    assert.ok(hasPalette(id) && existsSync(`apps/${id}`));
    const css = readFileSync(`apps/${id}/src/styles/globals.css`, "utf8");
    for (const [, name] of paletteCss(id, cleanPalette({ name: "x", main: "#102030", accent: "#804000" })!).matchAll(/--([\w-]+):/g)) assert.match(css, new RegExp(`^  --${name}: `, "m"), `${id} --${name}`);
    assert.match(readFileSync(`apps/${id}/src/layouts/Layout.astro`, "utf8"), /import\.meta\.glob\(.\.\.\/styles\/palette\.css/);
  }
  assert.equal(paletteCss("other", cleanPalette({ main: "#102030", accent: "#804000" })!), "");
});
