import { test } from "node:test";
import assert from "node:assert/strict";
import { imageProblem, looksLikeCode, tokenMayWrite, unsafeSvg } from "./staged.ts";

const blob = "a".repeat(40);

test("staged images stay in the media folder and name a git blob", () => {
  const check = (path: string, b: unknown = blob) => imageProblem({ path, blob: b }, "src/assets", (p) => p === "src/assets/there.png");
  assert.equal(check("src/assets/new.png"), null);
  assert.equal(check("src/assets/blog/new.webp"), null);
  for (const path of ["src/assets/there.png", "src/assets/../pages/x.png", "src/pages/x.png", "src/assets/x.astro", "src/assetsx/a.png"]) assert.equal(check(path), "folder", path);
  for (const b of ["", "abc", 1, null, `${blob}z`]) assert.equal(check("src/assets/new.png", b), "blob");
});

test("an SVG that could run scripts is refused", () => {
  assert.equal(unsafeSvg('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>'), false);
  for (const svg of ["<svg><script>1</script></svg>", '<svg onload="x()">', '<svg><a href="javascript:x">', "<svg><foreignObject/></svg>"]) assert.equal(unsafeSvg(svg), true, svg);
});

test("the site's edit token writes text in Markdown files and nothing that runs", () => {
  const md = "src/content/posts/a.md";
  assert.equal(tokenMayWrite(md, "Hello **you**\n\n![](../x.png)", "Hello"), true);
  assert.equal(tokenMayWrite(md, "```html\n<script>shown as code</script>\n```", ""), true);
  assert.equal(tokenMayWrite(md, "Hi <script>x</script>", "Hi"), false);
  assert.equal(tokenMayWrite(md, '<img src=x onerror="x()">', "Hi"), false);
  assert.equal(tokenMayWrite(md, "old\n<script>1</script>\nnew", "old\n<script>1</script>"), true);
  assert.equal(tokenMayWrite("src/pages/index.astro", "x", "y"), false);
  assert.equal(tokenMayWrite("src/lib/a.ts", "x", "y"), false);
  assert.equal(tokenMayWrite(md, "x", null), false);
  assert.equal(tokenMayWrite("src/content/a.mdx", "{process.env.KEY}", "a"), false);
  assert.equal(tokenMayWrite("src/content/a.mdx", "export const x = 1", "a"), false);
  assert.equal(tokenMayWrite("src/content/a.mdx", "import X from 'x'\n\nnew text", "import X from 'x'\n\nold"), true);
});

test("inline texts can't smuggle code into code files", () => {
  assert.equal(looksLikeCode("src/pages/index.astro", "Call us (24/7), we answer; always."), false);
  assert.equal(looksLikeCode("src/pages/index.astro", "eval(atob('x'))"), true);
  assert.equal(looksLikeCode("src/pages/index.astro", "{secret}"), true);
  assert.equal(looksLikeCode("src/content/site/en.json", "a = b {c}"), false);
});
