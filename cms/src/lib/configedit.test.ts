import { test } from "node:test";
import assert from "node:assert/strict";
import { editAstroConfig, editContentConfig, readAstroConfig, setProperty, trackAstroSchemas } from "./configedit.ts";
import { parseContentConfig } from "./detect.ts";

const CONFIG = `import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'

// Blog posts.
const posts = defineCollection({
  loader: glob({ base: './src/content/posts', pattern: '**/*.md' }),
  schema: z.object({
    title: z.string(),
    tags: z.array(z.string()).max(5), // custom rule stays
  }),
})

const pages = defineCollection({ loader: glob({ base: './src/content/pages', pattern: '**/*.md' }) })

export const collections = { posts, pages }
`;

test("object properties are set, added and removed in place", () => {
  const src = `x({ a: 1, // keep\n  b: [1, 2] })`;
  const open = src.indexOf("{");
  assert.equal(setProperty(src, open, "a", "2"), `x({ a: 2, // keep\n  b: [1, 2] })`);
  assert.equal(setProperty(src, open, "b", undefined), `x({ a: 1, // keep\n   })`);
  assert.equal(setProperty("f({})", 2, "site", "'x'"), "f({ site: 'x' })");
  assert.equal(setProperty("f({ a: 1 })", 2, "b", "2"), "f({ a: 1, b: 2 })");
  assert.equal(setProperty("f({\n  a: 1,\n})", 2, "b", "2"), "f({\n  a: 1,\n  b: 2,\n})");
  assert.equal(setProperty("f({\n  a: 1,\n  b: 2,\n})", 2, "a", undefined), "f({\n  b: 2,\n})");
  assert.equal(setProperty("f({ a: 1, b: 2 })", 2, "b", undefined), "f({ a: 1 })");
});

test("content config edits touch only the changed collection", () => {
  const out = editContentConfig(
    CONFIG,
    [{ name: "pages", kind: "glob", base: "src/content/pages", pattern: "**/*.{md,mdx}", fields: [{ name: "title", type: "string", required: true }, { name: "hero", type: "image", required: false }] }],
    [],
  );
  // posts is byte for byte the same, comments included.
  assert.ok(out.includes(CONFIG.slice(CONFIG.indexOf("// Blog posts."), CONFIG.indexOf("const pages"))));
  assert.match(out, /const pages = defineCollection\(\{\n  loader: glob\(\{ base: '\.\/src\/content\/pages', pattern: '\*\*\/\*\.\{md,mdx\}' \}\),\n  schema: \(\{ image \}\) =>/);
  const parsed = parseContentConfig(out);
  const pages = parsed.find((c) => c.name === "pages")!;
  assert.equal(pages.pattern, "**/*.{md,mdx}");
  assert.deepEqual(pages.fields.map((f) => [f.name, f.type, f.required]), [["title", "string", true], ["hero", "image", false]]);

  // Unchanged schema text survives a loader change (fields: null).
  const moved = editContentConfig(CONFIG, [{ name: "posts", kind: "glob", base: "src/blog", pattern: "**/*.md", fields: null }], []);
  assert.ok(moved.includes(".max(5), // custom rule stays"));
  assert.ok(moved.includes("base: './src/blog'"));
});

test("collections are added and removed with their imports", () => {
  const out = editContentConfig(
    CONFIG,
    [
      { name: "site-nav", kind: "file", file: "src/data/nav.json", part: "links", fields: [{ name: "label", type: "string", required: true }, { name: "author", type: "reference", collection: "posts", required: false }] },
      { name: "settings", kind: "file", file: "src/data/site.json", single: "site", fields: null },
    ],
    ["pages"],
  );
  assert.ok(!out.includes("const pages"));
  assert.match(out, /export const collections = \{ posts, 'site-nav': siteNav, settings \}/);
  assert.match(out, /file\('src\/data\/nav\.json', \{ parser: \(text\) => JSON\.parse\(text\)\.links \}\)/);
  // One whole file as one entry whose id is the file name: glob(), no parser.
  assert.match(out, /glob\(\{ base: '\.\/src\/data', pattern: 'site\.json' \}\)/);
  assert.match(out, /import \{ defineCollection, reference \} from 'astro:content'/);
  assert.match(out, /import \{ glob, file \} from 'astro\/loaders'/);
  assert.deepEqual(parseContentConfig(out).map((c) => c.name).sort(), ["posts", "settings", "site-nav"]);
  const parsed = Object.fromEntries(parseContentConfig(out).map((c) => [c.name, c]));
  assert.deepEqual([parsed["site-nav"].part, parsed["site-nav"].single, parsed.settings.single, parsed.settings.file], ["links", undefined, "site", "src/data/site.json"]);

  // Clearing every field removes the schema instead of writing an empty z.object().
  const cleared = editContentConfig(CONFIG, [{ name: "posts", kind: "glob", base: "src/content/posts", pattern: "**/*.md", fields: [] }], []);
  assert.match(cleared, /const posts = defineCollection\(\{\n  loader: glob\(\{ base: '\.\/src\/content\/posts', pattern: '\*\*\/\*\.md' \}\),\n\}\)/);

  // A missing config file is created.
  const fresh = editContentConfig(null, [{ name: "blog", kind: "glob", base: "src/content/blog", pattern: "**/*.md", fields: [{ name: "title", type: "string", required: true }] }], []);
  assert.match(fresh, /import \{ glob \} from 'astro\/loaders'/);
  assert.match(fresh, /import \{ z \} from 'astro\/zod'/);
  assert.match(fresh, /export const collections = \{ blog \}/);
});

test("astro.config site and i18n are edited without losing other options", () => {
  const src = `import { defineConfig } from "astro/config";\n\nexport default defineConfig({\n  integrations: [mdx()],\n  i18n: {\n    locales: ["en", "tr"],\n    defaultLocale: "en",\n    fallback: { tr: "en" },\n  },\n});\n`;
  const out = editAstroConfig(src, { site: "https://example.com", i18n: { locales: ["en", "tr", "de"], defaultLocale: "en", prefixDefaultLocale: true } });
  assert.match(out, /site: "https:\/\/example\.com"/);
  assert.match(out, /fallback: \{ tr: "en" \}/);
  assert.deepEqual(readAstroConfig(out), { site: "https://example.com", i18n: { locales: ["en", "tr", "de"], defaultLocale: "en", prefixDefaultLocale: true } });
  const off = editAstroConfig(out, { site: null, i18n: null });
  assert.deepEqual(readAstroConfig(off), { site: null, i18n: null });
  assert.match(off, /integrations: \[mdx\(\)\],/);
});

test("site data in YAML: glob() for one object, the site's reader for a part, JSON.parse when the id differs", () => {
  const out = editContentConfig(
    CONFIG,
    [
      { name: "settings", kind: "file", file: "src/data/settings.yml", single: "settings", fields: null },
      { name: "nav", kind: "file", file: "src/data/site.yaml", part: "nav", reader: "yaml.load", fields: null },
      { name: "meta", kind: "file", file: "src/data/site.json", single: "meta", fields: null },
    ],
    [],
  );
  assert.match(out, /glob\(\{ base: '\.\/src\/data', pattern: 'settings\.yml' \}\)/);
  assert.match(out, /file\('src\/data\/site\.yaml', \{ parser: \(text\) => yaml\.load\(text\)\.nav \}\)/);
  assert.match(out, /file\('src\/data\/site\.json', \{ parser: \(text\) => \(\{ meta: JSON\.parse\(text\) \}\) \}\)/);
});

test(".gitignore keeps .astro/collections/ for Astro's schema files", () => {
  assert.equal(trackAstroSchemas("node_modules/\n.astro/\ndist/\n"), "node_modules/\n.astro/*\ndist/\n!.astro/collections/\n");
  assert.equal(trackAstroSchemas("/.astro\n"), "/.astro/*\n!/.astro/collections/\n");
  assert.equal(trackAstroSchemas("dist/\n"), "dist/\n");
  const once = trackAstroSchemas(".astro/\n");
  assert.equal(trackAstroSchemas(once), once);
});

test("i18n keeps Astro's custom locale paths and manual routing", () => {
  const src = `export default defineConfig({\n  i18n: {\n    locales: ["es", { path: "french", codes: ["fr", "fr-CA"] }, "en"],\n    defaultLocale: "en",\n    routing: "manual",\n  },\n});\n`;
  assert.deepEqual(readAstroConfig(src).i18n, { locales: ["es", "french", "en"], defaultLocale: "en", prefixDefaultLocale: false, manual: true });
  const out = editAstroConfig(src, { i18n: { locales: ["french", "en", "de"], defaultLocale: "en", prefixDefaultLocale: true } });
  assert.match(out, /locales: \[\{ path: "french", codes: \["fr", "fr-CA"\] \}, "en", "de"\]/);
  assert.match(out, /routing: "manual"/);
  assert.ok(!out.includes("prefixDefaultLocale"));
});

test("i18n drops fallback and domains entries Astro would reject", () => {
  const src = `export default defineConfig({\n  i18n: {\n    locales: ["en", "tr", "de", "fr"],\n    defaultLocale: "en",\n    fallback: { tr: "en", de: "fr", fr: "en" },\n    domains: { de: "https://example.de", fr: "https://example.fr" },\n  },\n});\n`;
  // fr removed, tr becomes the default: every fallback entry is now invalid, one domain stays.
  const out = editAstroConfig(src, { i18n: { locales: ["en", "tr", "de"], defaultLocale: "tr", prefixDefaultLocale: false } });
  assert.ok(!out.includes("fallback"), out);
  assert.match(out, /domains: \{ de: "https:\/\/example\.de" \}/);
  const kept = editAstroConfig(src, { i18n: { locales: ["en", "tr", "de"], defaultLocale: "en", prefixDefaultLocale: false } });
  assert.match(kept, /fallback: \{ tr: "en" \}/);
});
