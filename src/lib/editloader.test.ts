import { test } from "node:test";
import assert from "node:assert/strict";
import { EDIT_COMPONENT_PATH, editLoaderSource, ensureEditLoader } from "./editloader.ts";

test("editLoaderSource embeds the app URL and removes the token from the URL", () => {
  const src = editLoaderSource("https://cms.example.com");
  assert.ok(src.includes('const APP = "https://cms.example.com"'));
  assert.ok(src.includes("history.replaceState"));
  assert.ok(src.includes('localStorage.setItem(KEY, incoming)'));
  assert.ok(src.includes('url.searchParams.delete("gitupcms_edit")'));
  assert.ok(src.includes("if (!token) return;"));
  assert.ok(src.indexOf("if (!token) return;") < src.indexOf("createElement"));
  assert.ok(src.includes("exp * 1000 <= Date.now()"));
  assert.ok(src.includes("/edit-bar.js?lang="));
  assert.match(src, /@layer base \{\s+:where\(\.rich-text/);
  assert.equal(EDIT_COMPONENT_PATH, "src/components/GitupcmsEdit.astro");
});

test("ensureEditLoader adds import and tag for a GitupcmsBridge layout", () => {
  const layout = `---\nimport GitupcmsBridge from '@/components/GitupcmsBridge.astro'\nimport Hreflang from '@/components/i18n/Hreflang.astro'\n---\n<body>\n    <GitupcmsBridge />\n</body>\n`;
  const out = ensureEditLoader(layout)!;
  assert.ok(out);
  assert.match(out, /import GitupcmsBridge from '@\/components\/GitupcmsBridge\.astro'\nimport GitupcmsEdit from '@\/components\/GitupcmsEdit\.astro'\nimport Hreflang/);
  assert.match(out, /<GitupcmsBridge \/>\n {4}<GitupcmsEdit \/>/);
  assert.equal(ensureEditLoader(out), out);
});

test("ensureEditLoader adds import and tag for a WuppycmsBridge layout", () => {
  const layout = `---\nimport WuppycmsBridge from "@/components/WuppycmsBridge.astro";\n---\n<WuppycmsBridge />\n`;
  const out = ensureEditLoader(layout)!;
  assert.ok(out);
  assert.match(out, /import WuppycmsBridge from "@\/components\/WuppycmsBridge\.astro";\nimport GitupcmsEdit from "@\/components\/GitupcmsEdit\.astro"/);
  assert.match(out, /<WuppycmsBridge \/>\n<GitupcmsEdit \/>/);
});

test("ensureEditLoader returns null when there is no Bridge", () => {
  const layout = `---\nimport Header from '@/components/Header.astro'\n---\n<Header />\n`;
  assert.equal(ensureEditLoader(layout), null);
});
