import { test } from "node:test";
import assert from "node:assert/strict";
import { detectSite, entryId, globToRegExp, jsonSchemaFields, matchesPattern, parseContentConfig, readDataEntries, writeDataEntries, type TreeEntry } from "./detect.ts";
import { parse, stringify } from "./serialization.ts";

const CONFIG = `
import { defineCollection, reference } from "astro:content";
import { glob, file } from "astro/loaders";
import { z } from "astro/zod";

// const ignored = defineCollection({ loader: glob({ base: "nope" }) });
const blog = defineCollection({
  loader: glob({ base: "./src/data/blog", pattern: "**/*.{md,mdx}" }),
  schema: ({ image }) => z.object({
    title: z.string(),
    description: z.string().optional(),
    pubDate: z.coerce.date(),
    heroImage: image().optional(),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
    category: z.enum(["news", "guide"]),
    author: reference("authors"),
    seo: z.object({ noindex: z.boolean().optional(), "og:title": z.string() }).optional(),
  }),
});

const authors = defineCollection({ loader: file("src/data/authors.json") });

export const collections = {
  blog,
  authors,
  docs: defineCollection({ schema: z.object({ title: z.string() }) }),
};
`;

const blob = (path: string): TreeEntry => ({ path, type: "blob", sha: path });
const tree = (path: string): TreeEntry => ({ path, type: "tree", sha: path });

test("glob patterns", () => {
  assert.ok(globToRegExp("**/*.{md,mdx}").test("a.md"));
  assert.ok(globToRegExp("**/*.{md,mdx}").test("x/y/a.mdx"));
  assert.ok(!globToRegExp("**/*.{md,mdx}").test("a.json"));
  assert.ok(!globToRegExp("**/[^_]*.md").test("dir/_draft.md"));
});

test("parses content.config.ts", () => {
  const [blog, authors, docs] = parseContentConfig(CONFIG);
  assert.equal(blog.name, "blog");
  assert.equal(blog.base, "src/data/blog");
  assert.equal(blog.pattern, "**/*.{md,mdx}");
  const byName = Object.fromEntries(blog.fields.map((f) => [f.name, f]));
  assert.deepEqual(Object.keys(byName), ["title", "description", "pubDate", "heroImage", "tags", "draft", "category", "author", "seo"]);
  assert.equal(byName.title.type, "string");
  assert.equal(byName.title.required, true);
  assert.equal(byName.description.required, false);
  assert.equal(byName.pubDate.type, "date");
  assert.equal(byName.heroImage.type, "image");
  assert.equal(byName.tags.type, "list");
  assert.equal(byName.tags.of?.type, "string");
  assert.deepEqual(byName.tags.default, []);
  assert.equal(byName.draft.default, false);
  assert.deepEqual(byName.category.options, ["news", "guide"]);
  assert.equal(byName.author.collection, "authors");
  assert.deepEqual(byName.seo.fields?.map((f) => f.name), ["noindex", "og:title"]);
  assert.equal(docs.name, "docs");
  assert.equal(docs.base, undefined);
  assert.equal(docs.legacy, "content");
  assert.equal(authors.file, "src/data/authors.json");
});

test("detects only the collections Astro loads", async () => {
  const files: Record<string, string> = {
    "src/content.config.ts": CONFIG,
    "src/data/blog/first.md": "---\ntitle: Hi\npubDate: 2024-01-02\nextra: 3\n---\nBody",
    "src/data/blog/second.md": "---\ntitle: Two\npubDate: 2024-02-02\n---\n",
    "src/data/blog/notes.txt": "ignored",
    "src/content/docs/intro.mdx": "---\ntitle: Intro\n---\n# Hello",
    "src/content/pages/about.md": "---\ntitle: About\n---\n",
  };
  const entries = [tree("public"), tree("public/images"), ...Object.keys(files).map(blob)];
  const site = await detectSite(entries, async (p) => files[p] ?? null, parse);

  assert.equal(site.configPath, "src/content.config.ts");
  // docs has no loader and pages is not declared: Astro 6+ loads neither.
  assert.deepEqual(site.collections.map((c) => c.name), ["blog"]);
  const [blog] = site.collections;
  assert.equal(blog.path, "src/data/blog");
  assert.equal(blog.extension, "md");
  assert.equal(blog.primary, "title");
  // Zod strips keys the schema does not list, so `extra` never reaches the site.
  assert.ok(!blog.fields.some((f) => f.name === "extra"));
  assert.equal(blog.fields.at(-1)?.type, "markdown");
  assert.deepEqual(site.media[0], { name: "default", label: "Media", input: "public/images", output: "/images" });
});

test("legacy.collectionsBackwardsCompat loads loader-less collections and src/content folders", async () => {
  const files: Record<string, string> = {
    "astro.config.mjs": "export default defineConfig({ legacy: { collectionsBackwardsCompat: true } })",
    "src/content/config.ts": `const team = defineCollection({ type: "data", schema: z.object({ name: z.string() }) });
export const collections = { team, docs: defineCollection({ schema: z.object({ title: z.string() }) }) };`,
    "src/content/docs/intro.mdx": "---\ntitle: Intro\n---\n# Hello",
    "src/content/pages/about.md": "---\ntitle: About\ncover: /images/a.jpg\nupdated: 2024-03-01\n---\n",
    "src/content/pages/_draft.md": "---\nsecret: true\n---\n",
    "src/content/team/ana.json": '{ "name": "Ana", "age": 30 }',
  };
  const site = await detectSite(Object.keys(files).map(blob), async (p) => files[p] ?? null, parse);
  assert.deepEqual(site.collections.map((c) => `${c.name}:${c.source}`), ["team:config", "docs:config", "pages:folder"]);
  const [team, docs, pages] = site.collections;
  assert.equal(team.format, "json");
  assert.deepEqual(team.fields.map((f) => f.name), ["name"]);
  assert.equal(docs.extension, "mdx");
  assert.equal(pages.fields.find((f) => f.name === "cover")?.type, "image");
  assert.equal(pages.fields.find((f) => f.name === "updated")?.type, "date");
  assert.ok(!pages.fields.some((f) => f.name === "secret"));
});

test("schemas in variables, extend, omit, spreads and loose objects", () => {
  const [a, b, c] = parseContentConfig(`
const base = z.object({ title: z.string(), draft: z.boolean() });
const seo = z.object({ ogImage: z.string().optional() });
export const collections = {
  a: defineCollection({ loader: glob({ base: "./src/a", pattern: ["**/*.md", "!**/_*.md"] }), schema: base.extend({ tags: z.array(z.string()) }).omit({ draft: true }) }),
  b: defineCollection({ loader: glob({ base: "./src/b", pattern: "*.json" }), schema: ({ image }) => z.object({ ...seo.shape, cover: image() }).partial().passthrough() }),
  c: defineCollection({ loader: glob({ base: "./src/c", pattern: "*.toml" }) }),
};`);
  assert.deepEqual(a.fields.map((f) => f.name), ["title", "tags"]);
  assert.deepEqual(a.pattern, ["**/*.md", "!**/_*.md"]);
  assert.equal(a.schema?.loose, false);
  assert.deepEqual(b.fields.map((f) => `${f.name}:${f.type}:${f.required}`), ["ogImage:string:false", "cover:image:false"]);
  assert.equal(b.schema?.loose, true);
  assert.equal(c.schema, null);
});

test("glob() patterns and entry ids follow Astro", () => {
  assert.ok(matchesPattern(["**/*.md", "!**/_*.md"], "x/post.md"));
  assert.ok(!matchesPattern(["**/*.md", "!**/_*.md"], "x/_draft.md"));
  assert.equal(entryId("Hello World.md"), "hello-world");
  assert.equal(entryId("guides/Intro/index.mdx"), "guides/intro");
});

test("toml round trip", () => {
  assert.equal(JSON.stringify(parse(stringify({ name: "Ana", tags: ["a"] }, "toml"), "toml")), '{"name":"Ana","tags":["a"]}');
});

test("frontmatter round trip", () => {
  const text = "---\ntitle: Hi\ndate: 2024-01-02\n---\n# Body\n";
  assert.equal(stringify(parse(text)), text);
  assert.deepEqual(parse("no frontmatter"), { body: "no frontmatter" });
});

test("resolves constants in glob base and multiline zod chains", () => {
  const [posts] = parseContentConfig(`
export const BLOG_PATH = "src/content/posts";
const posts = defineCollection({
  loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: \`./\${BLOG_PATH}\` }),
  schema: ({ image }) =>
    z.object({
      author: z.string().default(config.site.author),
      pubDatetime: z.date(),
      ogImage: image().or(z.string()).optional(),
      timezone: z
        .string()
        .optional()
        .transform(tz => tz || undefined),
      count: z
        .number(),
    }),
});
export const collections = { posts };
`);
  assert.equal(posts.base, "src/content/posts");
  const byName = Object.fromEntries(posts.fields.map((f) => [f.name, f]));
  assert.equal(byName.author.required, false);
  assert.equal(byName.pubDatetime.type, "date");
  assert.equal(byName.ogImage.type, "image");
  assert.equal(byName.timezone.required, false);
  assert.equal(byName.count.type, "number");
});

test("base and pattern without a loader are not a glob(): Astro ignores them", () => {
  const [posts] = parseContentConfig(`
const posts = defineCollection({ base: 'src/content/posts', pattern: '**/*.md', schema: z.object({ title: z.string() }) })
export const collections = { posts }`);
  assert.equal(posts.base, undefined);
  assert.equal(posts.legacy, "content");
});

test("schema strings use entry values to pick image or textarea inputs", async () => {
  const { mergeSampleFields } = await import("./detect.ts");
  const fields = mergeSampleFields(
    [
      { name: "image", type: "string" },
      { name: "description", type: "string" },
      { name: "notes", type: "string" },
      { name: "category", type: "string" },
      { name: "kind", type: "select", options: ["a"] },
    ],
    [
      { image: "/images/a.png", notes: "x".repeat(200), category: "news", kind: "a" },
      { image: "", category: "/images/not-every.png" },
      { category: "tips" },
    ],
  );
  assert.deepEqual(fields.map((f) => `${f.name}:${f.type}`), ["image:image", "description:text", "notes:text", "category:string", "kind:select"]);
});

test("file() collections are site data, with the parsers Gitupcms writes", async () => {
  const config = `
import { defineCollection } from 'astro:content'
import { file } from 'astro/loaders'
import { z } from 'astro/zod'
const authors = defineCollection({ loader: file('src/data/authors.yaml') })
const nav = defineCollection({ loader: file('src/data/site.json', { parser: (text) => JSON.parse(text).nav }), schema: z.object({ id: z.string(), label: z.string(), href: z.string() }) })
const settings = defineCollection({ loader: file('src/data/site.json', { parser: (text) => ({ site: JSON.parse(text)["settings"] }) }) })
const custom = defineCollection({ loader: file('src/data/x.csv', { parser: (text) => csv(text) }) })
export const collections = { authors, nav, settings, custom }
`;
  const files: Record<string, string> = {
    "src/content.config.ts": config,
    "src/data/authors.yaml": "ada:\n  name: Ada\n  role: Writer\n",
    "src/data/site.json": JSON.stringify({ nav: [{ id: "home", label: "Home", href: "/" }], settings: { title: "Acme", logo: "/logo.svg" } }),
    "src/data/x.csv": "a,b",
  };
  const schema = await detectSite(Object.keys(files).map(blob), async (p) => files[p] ?? null, parse);
  const by = Object.fromEntries(schema.collections.map((c) => [c.name, c]));
  assert.deepEqual(Object.keys(by), ["authors", "nav", "settings"]);
  assert.deepEqual([by.nav.path, by.nav.pattern, by.nav.data], ["src/data", "site.json", { part: "nav", single: undefined }]);
  assert.deepEqual(by.settings.data, { part: "settings", single: "site" });
  assert.deepEqual(by.settings.fields.map((f) => f.name), ["title", "logo"]);
  assert.deepEqual(by.authors.fields.map((f) => f.name), ["id", "name", "role"]);

  // Reading and writing keeps the rest of the file and the keyed shape.
  const root = parse(files["src/data/site.json"], "json");
  assert.deepEqual(readDataEntries(by.settings, root), { title: "Acme", logo: "/logo.svg" });
  const written = writeDataEntries(by.nav, root, { entries: [{ id: "blog", label: "Blog", href: "/blog" }] }) as any;
  assert.deepEqual(written.settings, root.settings);
  assert.deepEqual(written.nav, [{ id: "blog", label: "Blog", href: "/blog" }]);
  const authors = parse(files["src/data/authors.yaml"], "yaml");
  const form = readDataEntries(by.authors, authors);
  assert.deepEqual(form.entries, [{ id: "ada", name: "Ada", role: "Writer" }]);
  assert.deepEqual(writeDataEntries(by.authors, authors, form), authors);
});

test("plain z.object schemas expose their field sources", async () => {
  const { simpleShape } = await import("./detect.ts");
  assert.deepEqual(simpleShape("z.object({ title: z.string(), tags: z.array(z.string()).max(5) })"), [["title", "z.string()"], ["tags", "z.array(z.string()).max(5)"]]);
  assert.deepEqual(simpleShape("({ image }) =>\n    z.object({\n      cover: image(),\n    })"), [["cover", "image()"]]);
  assert.equal(simpleShape("z.object({ a: z.string() }).extend({ b: z.string() })"), null);
  assert.equal(simpleShape("z.object({ ...base.shape })"), null);
  assert.equal(simpleShape("schema"), null);
});

// Real output of Astro's JSON Schema step (z.toJSONSchema, io: "input") for a schema built with spreads and extend().
const POST_SCHEMA = {"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"title":{"type":"string"},"description":{"type":"string"},"pubDate":{"type":"string","format":"date-time"},"draft":{"default":false,"type":"boolean"},"cover":{"type":"string"},"tags":{"type":"array","items":{"type":"string"}},"kind":{"type":"string","enum":["a","b"]},"author":{"anyOf":[{"type":"string"},{"type":"object","properties":{"id":{"type":"string"},"collection":{"type":"string"}},"required":["id","collection"]}]},"meta":{"anyOf":[{"type":"object","properties":{"n":{"type":"integer"}},"required":["n"]},{"type":"null"}]},"order":{"type":"number"},"$schema":{"type":"string"}},"required":["title","pubDate","cover","tags","kind","author","meta","order"]};
const NAV_SCHEMA = {"anyOf":[{"type":"array","items":{"type":"object","properties":{"id":{"type":"string"},"label":{"type":"string"}},"required":["id","label"]}},{"type":"object","properties":{"$schema":{"type":"string"}},"additionalProperties":{"type":"object","properties":{"id":{"type":"string"},"label":{"type":"string"}},"required":["id","label"]}}]};

test("Astro's generated JSON Schema gives the exact fields of code-built schemas", async () => {
  const fields = jsonSchemaFields(POST_SCHEMA, [{ name: "cover", type: "image" }, { name: "author", type: "reference", collection: "authors" }])!;
  const show = (f: any): string => `${f.name}:${f.type}${f.required ? "!" : ""}${f.options ? `(${f.options})` : ""}${f.of ? `<${f.of.type}>` : ""}${f.fields ? `{${f.fields.map(show)}}` : ""}`;
  assert.deepEqual(fields.map(show), ["title:string!", "description:string", "pubDate:date!", "draft:boolean", "cover:image!", "tags:list!<string>", "kind:select!(a,b)", "author:reference!", "meta:object!{n:number!}", "order:number!"]);
  assert.equal(fields.find((f) => f.name === "draft")!.default, false);
  assert.equal(fields.find((f) => f.name === "author")!.collection, "authors");
  assert.deepEqual(jsonSchemaFields(NAV_SCHEMA)!.map(show), ["id:string!", "label:string!"]);
  assert.equal(jsonSchemaFields({ type: "string" }), null);

  // detectSite prefers the committed schema file over reading the code.
  const config = `
import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { postSchema } from './schemas'
const posts = defineCollection({ loader: glob({ base: './src/content/posts', pattern: '*.md' }), schema: postSchema })
export const collections = { posts }
`;
  const files: Record<string, string> = {
    "src/content.config.ts": config,
    "src/content/posts/a.md": "---\ntitle: A\n---\nHi",
    ".astro/collections/posts.schema.json": JSON.stringify(POST_SCHEMA),
  };
  const schema = await detectSite(Object.keys(files).map(blob), async (p) => files[p] ?? null, parse);
  assert.deepEqual(schema.collections[0].fields.map((f) => f.name), ["title", "description", "pubDate", "draft", "cover", "tags", "kind", "author", "meta", "order", "body"]);
});

test("YAML and TOML site data: glob() of one file, and the site's own parse calls", async () => {
  const config = `
import { defineCollection } from 'astro:content'
import { file, glob } from 'astro/loaders'
import yaml from 'js-yaml'
import { parse } from 'smol-toml'
const settings = defineCollection({ loader: glob({ base: './src/data', pattern: 'settings.yaml' }) })
const nav = defineCollection({ loader: file('src/data/site.yaml', { parser: (text) => yaml.load(text).nav }) })
const footer = defineCollection({ loader: file('src/data/site.toml', { parser: (text) => ({ footer: parse(text).footer }) }) })
export const collections = { settings, nav, footer }
`;
  const parsed = Object.fromEntries(parseContentConfig(config).map((c) => [c.name, c]));
  assert.deepEqual([parsed.settings.file, parsed.settings.single, parsed.settings.part], ["src/data/settings.yaml", "settings", undefined]);
  assert.deepEqual([parsed.nav.part, parsed.nav.reader, parsed.nav.customParser], ["nav", "yaml.load", undefined]);
  assert.deepEqual([parsed.footer.part, parsed.footer.single, parsed.footer.reader], ["footer", "footer", "parse"]);

  const files: Record<string, string> = {
    "src/content.config.ts": config,
    "src/data/settings.yaml": "title: Acme\nlogo: /logo.svg\n",
    "src/data/site.yaml": "nav:\n  - id: home\n    label: Home\n",
    "src/data/site.toml": "[footer]\ntext = \"Hi\"\n",
  };
  const schema = await detectSite(Object.keys(files).map(blob), async (p) => files[p] ?? null, parse);
  const by = Object.fromEntries(schema.collections.map((c) => [c.name, c]));
  assert.deepEqual(Object.keys(by).sort(), ["footer", "nav", "settings"]);
  assert.deepEqual(readDataEntries(by.settings, parse(files["src/data/settings.yaml"], "yaml")), { title: "Acme", logo: "/logo.svg" });
  assert.deepEqual(readDataEntries(by.nav, parse(files["src/data/site.yaml"], "yaml")).entries, [{ id: "home", label: "Home" }]);
  assert.deepEqual({ ...readDataEntries(by.footer, parse(files["src/data/site.toml"], "toml")) }, { text: "Hi" });
});

test("Markdown pages in src/pages become the astro-pages collection, without _ files and folders", async () => {
  const files: Record<string, string> = {
    "src/pages/index.astro": "---\n---\n",
    "src/pages/about.md": "---\ntitle: About\n---\nHi",
    "src/pages/docs/intro.mdx": "---\ntitle: Intro\n---\n",
    "src/pages/_draft.md": "---\nsecret: true\n---\n",
    "src/pages/_parts/note.md": "---\nsecret: true\n---\n",
  };
  const site = await detectSite(Object.keys(files).map(blob), async (p) => files[p] ?? null, parse);
  const pages = site.collections.find((c) => c.name === "astro-pages")!;
  assert.equal(pages.label, "Pages");
  assert.deepEqual(Object.keys(files).filter((p) => p.startsWith("src/pages/") && matchesPattern(pages.pattern, p.slice(10))), ["src/pages/about.md", "src/pages/docs/intro.mdx"]);
  assert.deepEqual(pages.fields.map((f) => f.name).filter((n) => n !== "body"), ["title"]);
});

test("an entry is not named by a field whose samples are objects (z.record reads as string)", async () => {
  const files: Record<string, string> = {
    "src/content.config.ts": `import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
const site = defineCollection({ loader: glob({ base: "./src/content/site", pattern: "*.json" }), schema: z.object({ nav: z.record(z.string(), z.string()).optional(), tagline: z.string() }) });
export const collections = { site };`,
    "src/content/site/en.json": '{ "nav": { "about": "About" }, "tagline": "Repairs in London" }',
  };
  const site = await detectSite(Object.keys(files).map(blob), async (p) => files[p] ?? null, parse);
  assert.equal(site.collections.find((c) => c.name === "site")?.primary, "tagline");
});
