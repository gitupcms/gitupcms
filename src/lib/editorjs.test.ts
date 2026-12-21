import test from "node:test";
import assert from "node:assert/strict";
import { blocksToMarkdown, canEditVisually, markdownToBlocks } from "./editorjs.ts";

const roundTrip = (md: string) => blocksToMarkdown(markdownToBlocks(md));

test("each block type round-trips through Editor.js blocks", () => {
  const samples = [
    "Hello world.",
    "# Title\n\n## Subtitle\n\n###### Small",
    "- one\n- two\n- three",
    "1. first\n2. second",
    "> A quote",
    "```bash\npnpm i\n```",
    "```\nplain code\n```",
  ];
  for (const md of samples) {
    assert.equal(roundTrip(md), md);
    assert.equal(canEditVisually(md), true);
  }
});

test("nested lists survive the round trip", () => {
  const md = "- a\n  - b\n  - c\n- d";
  const blocks = markdownToBlocks(md);
  assert.equal(blocks[0].type, "list");
  assert.equal(blocks[0].data.style, "unordered");
  assert.deepEqual(blocks[0].data.items[0].items.map((i: any) => i.content), ["b", "c"]);
  assert.equal(roundTrip(md), md);
  assert.equal(canEditVisually(md), true);
});

test("task lists become Editor.js checklists and keep their checked state", () => {
  const md = "- [x] done **b**\n- [ ] todo\n  - [ ] sub";
  const blocks = markdownToBlocks(md);
  assert.equal(blocks[0].data.style, "checklist");
  assert.deepEqual(blocks[0].data.items.map((i: any) => i.meta.checked), [true, false]);
  assert.equal(roundTrip(md), md);
  assert.equal(canEditVisually("- [x] a\n- b"), false);
  assert.equal(blocksToMarkdown([{ type: "list", data: { style: "checklist", items: [{ content: "x", meta: { checked: true }, items: [] }] } }] as any), "- [x] x");
});

test("mixed inline formatting converts to the HTML subset and back", () => {
  const md = "Intro **bold**, _italic_, [a link](https://x.com) and `code`.";
  const blocks = markdownToBlocks(md);
  assert.equal(
    blocks[0].data.text,
    'Intro <b>bold</b>, <i>italic</i>, <a href="https://x.com">a link</a> and <code class="inline-code">code</code>.',
  );
  assert.equal(roundTrip(md), "Intro **bold**, *italic*, [a link](https://x.com) and `code`.");
  assert.equal(canEditVisually(md), true);
});

test("HTML characters are escaped in inline content", () => {
  const md = "a & b < c";
  const blocks = markdownToBlocks(md);
  assert.equal(blocks[0].data.text, "a &amp; b &lt; c");
  assert.equal(roundTrip(md), md);
  assert.equal(canEditVisually(md), true);
});

test("strong/em from sanitizers are accepted like b/i", () => {
  const md = blocksToMarkdown([{ type: "paragraph", data: { text: "a <strong>bold</strong> <em>italic</em>" } }]);
  assert.equal(md, "a **bold** *italic*");
});

test("code blocks keep markdown characters and markup untouched", () => {
  const md = "```md\n**bold** and <tag>\n```";
  const blocks = markdownToBlocks(md);
  assert.deepEqual(blocks[0], { type: "code", data: { code: "**bold** and <tag>", language: "md" } });
  assert.equal(roundTrip(md), md);
  assert.equal(canEditVisually(md), true);
});

test("unsupported bodies fall back to source", () => {
  assert.equal(canEditVisually("| a | b |\n| - | - |\n| 1 | 2 |"), false);
  assert.equal(canEditVisually("<div>raw html</div>"), false);
  assert.equal(canEditVisually('import X from "y"'), false);
  assert.equal(canEditVisually("<Component />"), false);
  assert.equal(canEditVisually("![alt](/images/x.png)"), false);
  assert.equal(canEditVisually("---"), false);
});

test("plain-text markdown characters are escaped and round-trip", () => {
  for (const md of ["Hello\\_world", "a_b_c snake_case", "Text with \\*literal\\* star"]) {
    assert.equal(canEditVisually(md), true);
    const once = roundTrip(md);
    assert.equal(roundTrip(once), once);
  }
  assert.equal(markdownToBlocks("Hello\\_world")[0].data.text, "Hello_world");
  assert.equal(roundTrip("Hello\\_world"), "Hello_world");
  assert.equal(canEditVisually("Hello\\_world"), true);
  assert.equal(roundTrip("Text with \\*literal\\* star"), "Text with \\*literal\\* star");
});

test("intra-word underscores stay unescaped; emphasis underscores are escaped", () => {
  assert.equal(roundTrip("a_b_c snake_case"), "a_b_c snake_case");
  assert.equal(canEditVisually("a_b_c snake_case"), true);
  assert.equal(blocksToMarkdown([{ type: "paragraph", data: { text: "_x_" } }]), "\\_x\\_");
});

test("literal stars typed in Editor.js are escaped back to markdown", () => {
  const md = blocksToMarkdown([{ type: "paragraph", data: { text: "<p>*yıldız*</p>" } }]);
  assert.equal(md, "\\*yıldız\\*");
});

test("empty markdown produces no blocks and empty output", () => {
  assert.deepEqual(markdownToBlocks(""), []);
  assert.equal(blocksToMarkdown([]), "");
  assert.equal(canEditVisually(""), true);
});
