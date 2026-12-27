import { test } from "node:test";
import assert from "node:assert/strict";
import { afterCommit, braceArrowExports, rawTextSlots, exportTarget, globMatcher, globOptions, pageRoutes } from "./instant-paths.ts";

test("exportTarget follows exports maps, wildcards and conditions", () => {
  const lucide = { exports: { ".": { import: "./src/lucide-astro.ts" }, "./icons/*": { import: "./src/icons/*.ts" } } };
  assert.equal(exportTarget(lucide, ""), "./src/lucide-astro.ts");
  assert.equal(exportTarget(lucide, "icons/arrow-right"), "./src/icons/arrow-right.ts");
  assert.equal(exportTarget({ exports: { ".": { types: "./a.d.ts", require: "./a.cjs", default: "./a.mjs" } } }, ""), "./a.mjs");
  assert.equal(exportTarget({ exports: "./x.js" }, ""), "./x.js");
  assert.equal(exportTarget({ module: "./m.js", main: "./c.js" }, ""), "./m.js");
  assert.equal(exportTarget({ exports: { "./tailwind.css": { style: "./t.css" } } }, "tailwind.css", ["style", "default"]), "./t.css");
});

test("globMatcher handles **, braces and negation", () => {
  const images = globMatcher(["src/assets/**/*.{webp,png}"]);
  assert.ok(images("src/assets/a.png"));
  assert.ok(images("src/assets/x/y/b.webp"));
  assert.ok(!images("src/assets/a.jpg"));
  assert.ok(!images("src/assetsx/a.png"));
  const md = globMatcher(["*.md", "!draft.md"]);
  assert.ok(md("a.md") && !md("draft.md") && !md("x/a.md"));
});

test("pageRoutes tries static pages before params and rest params", () => {
  const routes = pageRoutes(["src/pages/[...locale]/index.astro", "src/pages/[...locale]/blog/[slug].astro", "src/pages/[...locale]/blog/index.astro", "src/pages/about.astro", "src/pages/_hidden.astro"]);
  assert.deepEqual(routes.map((r) => r.file), ["src/pages/about.astro", "src/pages/[...locale]/blog/index.astro", "src/pages/[...locale]/index.astro", "src/pages/[...locale]/blog/[slug].astro"]);
  const slug = routes.find((r) => r.file.endsWith("[slug].astro"))!;
  assert.deepEqual("/en/blog/welcome".match(slug.re)!.slice(1), ["en", "welcome"]);
  assert.deepEqual("/blog/welcome".match(slug.re)!.slice(1), [undefined, "welcome"]);
  assert.ok(routes[0].re.test("/about/"));
});

test("braceArrowExports gives expression-bodied exports a block body", () => {
  const src = "---\nimport x from 'x'\nexport const getStaticPaths = () => entryPaths('posts')\n\nconst { a } = Astro.props\n---\n<p>{a}</p>";
  assert.equal(braceArrowExports(src), "---\nimport x from 'x'\nexport const getStaticPaths = () => { return (entryPaths('posts')) }\n\nconst { a } = Astro.props\n---\n<p>{a}</p>");
  const multi = "---\nexport const getStaticPaths = async () => [\n  ...(await a()),\n  { params: { x: ';' } },\n]\nconst b = 1\n---\n";
  assert.match(braceArrowExports(multi), /=> \{ return \(\[\n {2}\.\.\.\(await a\(\)\),\n {2}\{ params: \{ x: ';' \} \},\n\]\) \}\nconst b = 1/);
  const braced = "---\nexport const prerender = true\nexport const getStaticPaths = () => { return [] }\n---\n";
  assert.equal(braceArrowExports(braced), braced);
});

test("rawTextSlots: a slot inside a textarea becomes the slot's rendered text", () => {
  const src = '<textarea {...props}>{value ?? <slot />}</textarea>\n<div><slot /></div>';
  assert.equal(rawTextSlots(src), '<textarea {...props}>{value ?? Astro.slots.render("default")}</textarea>\n<div><slot /></div>');
});

test("a published file stays in the instant preview, new ones and images included", () => {
  const before = { sha: "a", files: { "src/a.astro": "old", "src/b.astro": "b" }, paths: ["src/a.astro", "src/b.astro"] };
  const after = afterCommit(before, { "src/a.astro": "new", "src/c.astro": "c" }, ["src/a.astro", "src/c.astro", "public/x.webp"]);
  assert.deepEqual(after.files, { "src/a.astro": "new", "src/b.astro": "b", "src/c.astro": "c" });
  assert.deepEqual(after.paths, ["src/a.astro", "src/b.astro", "src/c.astro", "public/x.webp"]);
  assert.equal(before.files["src/a.astro"], "old");
});

test("a glob's options: ?raw files are texts, as Vite gives them", () => {
  assert.deepEqual(globOptions('{ eager: true, query: "?raw", import: "default" }'), { eager: true, pick: "default", query: "?raw" });
  assert.deepEqual(globOptions("{ as: 'raw' }"), { eager: false, pick: undefined, query: "?raw" });
  assert.deepEqual(globOptions(""), { eager: false, pick: undefined, query: "" });
});
