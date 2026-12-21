import test from "node:test";
import assert from "node:assert/strict";
import { BUTTON_CLASS, blocksToMarkdown, buttonLink, hasTailwind4, canEditVisually, markdownToBlocks, preserveOuterWhitespace } from "./editorjs.ts";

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
  assert.equal(canEditVisually("| a | b |\n| :- | -: |\n| 1 | 2 |"), false);
  assert.equal(canEditVisually("<div>raw html</div>"), false);
  assert.equal(canEditVisually('import X from "y"'), false);
  assert.equal(canEditVisually("<Component />"), false);
  assert.equal(canEditVisually('![alt](/images/x.png "title")'), false);
  assert.equal(canEditVisually("text ![alt](/images/x.png) text"), false);
  assert.equal(canEditVisually('a <span class="x">b</span>'), false);
  assert.equal(canEditVisually('a <span style="color: red;">b'), false);
  assert.equal(canEditVisually('<a href="/x">b</a>'), false);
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

const same = (md: string) => {
  assert.equal(roundTrip(md), md);
  assert.equal(canEditVisually(md), true, md);
};

test("text color is a span in Markdown and a font tag in the editor", () => {
  const md = 'a <span style="color: #dc2626;">red **bold**</span> b';
  assert.equal(markdownToBlocks(md)[0].data.text, 'a <font style="color: #dc2626;">red <b>bold</b></font> b');
  same(md);
  same('<span style="color: rgb(1, 2, 3);">whole paragraph</span>');
  same('- item <span style="color: var(--brand);">x</span>');
  const text = (html: string) => blocksToMarkdown([{ type: "paragraph", data: { text: html } }]);
  assert.equal(text('<font style="background-color: red;">x</font>'), "x");
  assert.equal(text('<font color="#2563eb">x</font>'), '<span style="color: #2563eb;">x</span>');
  assert.equal(text('<font style="color: url(javascript:1);">x</font>'), "x");
  assert.equal(text('<font style="background-color: red; color: blue;">x</font>'), '<span style="color: blue;">x</span>');
});

test("images: caption is the alt text", () => {
  const md = "![A roof \\[2\\]](/images/x.png)";
  assert.deepEqual(markdownToBlocks(md)[0], { type: "image", data: { file: { url: "/images/x.png" }, caption: "A roof [2]" } });
  same(md);
  same("![](../../assets/a.webp)");
  assert.equal(blocksToMarkdown([{ type: "image", data: { file: { url: "/a (1).png" }, caption: "x<br><b>y</b>" } }]), "![x y](/a%20%281%29.png)");
  assert.equal(blocksToMarkdown([{ type: "image", data: { file: { url: "" }, caption: "" } }]), "");
});

test("tables: headings, no headings, pipes and line breaks in cells", () => {
  const md = "| a | b |\n| --- | --- |\n| **1** | x \\| y |\n| two<br />lines |  |";
  const { data } = markdownToBlocks(md)[0];
  assert.deepEqual(data, { withHeadings: true, content: [["a", "b"], ["<b>1</b>", "x | y"], ["two<br>lines", ""]] });
  same(md);
  same("|  |  |\n| --- | --- |\n| 1 | 2 |");
  assert.equal(canEditVisually("a | b\n-|-----\n1   | 2"), true);
  assert.equal(blocksToMarkdown([{ type: "table", data: { withHeadings: true, content: [["", ""]] } }]), "");
});

test("buttons are styled links with safe addresses", () => {
  const button = (data: object) => blocksToMarkdown([{ type: "button", data }]);
  const md = button({ text: 'Get *a* <quote> & "go"', link: "/contact/?a=1&b=2" });
  assert.match(md, /^<a class="gitupcms-button" href="\/contact\/\?a=1&amp;b=2" style="/);
  assert.deepEqual({ ...markdownToBlocks(md)[0].data, style: "" }, { text: 'Get *a* <quote> & "go"', link: "/contact/?a=1&b=2", style: "" });
  same(md);
  same(md.replace(/style="[^"]*"/, 'style="color:red"'));
  assert.equal(button({ text: "x", link: "javascript:alert(1)" }), "");
  assert.equal(button({ text: "", link: "/x" }), "");
  assert.equal(buttonLink("example.com/a"), "https://example.com/a");
  assert.equal(buttonLink("tel:+905465135855"), "tel:+905465135855");
});

test("saving keeps the blank lines around the body and drops empty list items", () => {
  assert.equal(preserveOuterWhitespace("a\n\nb", "\nold\n"), "\na\n\nb\n");
  assert.equal(preserveOuterWhitespace("a", "old"), "a");
  assert.equal(preserveOuterWhitespace("a", "\n"), "a\n");
  const items = [{ content: "x", items: [] }, { content: "", items: [] }];
  assert.equal(blocksToMarkdown([{ type: "list", data: { style: "ordered", items } }]), "1. x");
  assert.equal(canEditVisually("a\n\n- x\n-\n"), true);
  assert.equal(canEditVisually("- x\n-\n- y"), true);
  assert.equal(canEditVisually("a\n-"), false);
});

test("on a Tailwind 4 site colors and new buttons are classes, and both forms open in the editor", () => {
  const colored = (md: string) => blocksToMarkdown(markdownToBlocks(md), { tailwind: true });
  assert.equal(colored('a <span style="color: #d08700;">b</span>'), 'a <span class="text-yellow-600">b</span>');
  assert.equal(colored('a <span style="color: #CA8A04;">b</span>'), 'a <span class="text-[#ca8a04]">b</span>');
  assert.equal(colored('a <span style="color: var(--x);">b</span>'), 'a <span style="color: var(--x);">b</span>');
  for (const md of ['a <span class="text-yellow-600">b</span>', 'a <span class="text-[#ca8a04]">b</span>', 'a <span style="color: #ca8a04;">b</span>']) assert.equal(canEditVisually(md), true, md);
  assert.equal(colored('a <span class="text-yellow-600">b</span>'), 'a <span class="text-yellow-600">b</span>');
  assert.equal(canEditVisually('a <span class="text-lg">b</span>'), false);

  const button = blocksToMarkdown([{ type: "button", data: { text: "Go", link: "/x" } }], { tailwind: true });
  assert.equal(button, `<a class="${BUTTON_CLASS}" href="/x">Go</a>`);
  assert.equal(canEditVisually(button), true);
  assert.equal(roundTrip(button), button);
  const styled = blocksToMarkdown([{ type: "button", data: { text: "Go", link: "/x" } }]);
  assert.match(styled, /^<a class="gitupcms-button" href="\/x" style="/);
  assert.equal(colored(styled), styled);
});

test("Tailwind 4 is read from package.json", () => {
  assert.equal(hasTailwind4('{"dependencies":{"@tailwindcss/vite":"^4.1.17"}}'), true);
  assert.equal(hasTailwind4('{"devDependencies":{"tailwindcss": "^4.1.17"}}'), true);
  assert.equal(hasTailwind4('{"dependencies":{"tailwindcss":"^3.4.0","tailwind-merge":"^4.0.0"}}'), false);
  assert.equal(hasTailwind4(null), false);
});
