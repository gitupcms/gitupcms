import { test } from "node:test";
import assert from "node:assert/strict";
import { EDIT_COMPONENT_PATH, editLoaderSource, ensureEditLoader } from "./editloader.ts";

test("editLoaderSource embeds the app URL and removes the token from the URL", () => {
  const src = editLoaderSource("https://cms.example.com");
  assert.ok(src.includes('const APP = "https://cms.example.com"'));
  assert.ok(src.includes("history.replaceState"));
  assert.ok(src.includes('if (ours(incoming)) try { localStorage.setItem(KEY, incoming)'));
  assert.ok(src.includes("if (window.top !== window) return;"));
  assert.ok(src.includes('url.searchParams.delete("gitupcms_edit")'));
  assert.ok(src.includes("if (!token || !ours(token)) return;"));
  assert.ok(src.indexOf("!ours(token)) return;") < src.indexOf("createElement"));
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
  assert.match(out, /import WuppycmsBridge from "@\/components\/WuppycmsBridge\.astro";\nimport GitupcmsEdit from "@\/components\/GitupcmsEdit\.astro";/);
  assert.match(out, /<WuppycmsBridge \/>\n<GitupcmsEdit \/>/);
});

test("ensureEditLoader returns null when there is no Bridge", () => {
  const layout = `---\nimport Header from '@/components/Header.astro'\n---\n<Header />\n`;
  assert.equal(ensureEditLoader(layout), null);
});

/** Runs the loader's script with a fake browser; returns what it stored, the address it left and the scripts it added. */
const runLoader = (href: string, { stored = null as string | null, framed = false } = {}) => {
  const code = /<script is:inline>([\s\S]*?)<\/script>/.exec(editLoaderSource("https://cms.example.com"))![1];
  const store = new Map(stored ? [["gitupcms-edit", stored]] : []);
  const scripts: any[] = [];
  let address = href;
  const window: any = {};
  window.top = framed ? {} : window;
  new Function("window", "location", "localStorage", "history", "document", code)(
    window,
    { href, origin: new URL(href).origin },
    { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    { state: null, replaceState: (_: unknown, __: string, to: string) => (address = to) },
    { documentElement: { lang: "tr" }, createElement: () => ({}), head: { appendChild: (el: any) => scripts.push(el.src) } },
  );
  return { stored: store.get("gitupcms-edit") ?? null, address, scripts };
};
const tokenFor = (origin: string) => `${Buffer.from(JSON.stringify({ origin })).toString("base64url")}.sig`;

test("the loader takes this site's token from the hash (or the old query) and cleans the address", () => {
  const token = tokenFor("https://site.com");
  for (const href of [`https://site.com/blog/?a=1#gitupcms_edit=${token}`, `https://site.com/blog/?a=1&gitupcms_edit=${token}`])
    assert.deepEqual(runLoader(href), { stored: token, address: "/blog/?a=1", scripts: ["https://cms.example.com/edit-bar.js?lang=tr"] });
  assert.deepEqual(runLoader("https://site.com/?gitupcms_edit=none#top", { stored: token }), { stored: token, address: "/#top", scripts: ["https://cms.example.com/edit-bar.js?lang=tr"] });
});

test("the loader ignores another site's token, a visitor, and a page in a frame", () => {
  const mine = tokenFor("https://site.com");
  const foreign = tokenFor("https://evil.com");
  assert.equal(runLoader(`https://site.com/#gitupcms_edit=${foreign}`, { stored: mine }).stored, mine);
  assert.deepEqual(runLoader(`https://site.com/#gitupcms_edit=${foreign}`), { stored: null, address: "/", scripts: [] });
  assert.deepEqual(runLoader("https://site.com/#top"), { stored: null, address: "https://site.com/#top", scripts: [] });
  assert.deepEqual(runLoader("https://site.com/", { stored: mine, framed: true }).scripts, []);
});
