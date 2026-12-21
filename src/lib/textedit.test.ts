import { test } from "node:test";
import { parse as parseYaml } from "yaml";
import assert from "node:assert/strict";
import { applyAnswer, applyEdit, countText, countWholeText, pickBodySource, replaceText, textSources } from "./textedit.ts";

test("text matches across wraps and encodings", () => {
  const astro = `<h1 class="x">\n  Tom &amp; Jerry\n  rules\n</h1>`;
  assert.equal(countText(astro, "Tom & Jerry rules"), 1);
  assert.equal(replaceText(astro, "Tom & Jerry rules", "A & B"), `<h1 class="x">\n  A &amp; B\n</h1>`);

  const data = `{"q": "He said \\"hi\\"", "a": "ok"}`;
  assert.equal(replaceText(data, 'He said "hi"', 'Say "yo"'), `{"q": "Say \\"yo\\"", "a": "ok"}`);

  assert.equal(replaceText("<p>Hi</p><p>Hi</p>", "Hi", "Yo"), null);
  assert.equal(replaceText("<p>Hi</p>", "Nope", "Yo"), null);
});

test("AI edits apply exactly or loosely, never ambiguously", () => {
  assert.equal(applyEdit("<a>\n    <b>x</b>\n</a>", "<b>x</b>", "<b>y</b>"), "<a>\n    <b>y</b>\n</a>");
  assert.equal(applyEdit("<a>\n  <b>\n    x\n  </b>\n</a>", "<b>\nx\n</b>", "<i>y</i>"), "<a>\n  <i>y</i>\n</a>");
  assert.throws(() => applyEdit("x x", "x", "y"), /more than once/);
  assert.throws(() => applyEdit("x", "z", "y"), /not found/);
});

test("a selected text's source prefers whole values in the page's language", () => {
  assert.equal(countWholeText(`{"title": "Contact", "kicker": "Contact us"}`, "Contact"), 1);
  assert.equal(countWholeText(`<a>Contact</a> <p>Contact form</p>`, "Contact"), 1);
  assert.equal(countWholeText(`title: Contact\nbody: Contact me`, "Contact"), 1);
  assert.equal(countWholeText(`const contact = t.contact.title`, "Contact"), 0);
  const located = [
    { path: "src/content/menus/fr.json", count: 1, whole: 1 },
    { path: "src/components/Footer.astro", count: 1, whole: 0 },
    { path: "src/content/site/en.json", count: 3, whole: 1 },
    { path: "src/content/menus/en.json", count: 1, whole: 1 },
  ];
  assert.deepEqual(textSources(located, "/en/contact/"), ["src/content/menus/en.json", "src/content/site/en.json", "src/content/menus/fr.json"]);
  assert.deepEqual(textSources([{ path: "a.astro", count: 1, whole: 0 }], "/"), ["a.astro"]);
});

test("pickBodySource picks the unique body with enough matches and leaves ties for the caller", () => {
  assert.equal(pickBodySource(new Map([["src/content/posts/tr/a.md", 3], ["src/content/other.md", 1]]), 5), "src/content/posts/tr/a.md");
  assert.equal(pickBodySource(new Map([["src/content/posts/tr/a.md", 1]]), 1), "src/content/posts/tr/a.md");
  assert.equal(pickBodySource(new Map([["src/content/posts/tr/a.md", 1]]), 4), null);
  assert.equal(pickBodySource(new Map(), 3), null);
  assert.deepEqual(pickBodySource(new Map([["b.md", 2], ["a.md", 2], ["c.md", 1]]), 4), ["a.md", "b.md"]);
});

test("a text found as is gets the escapes its spot needs", () => {
  // JSON: quotes and backslashes escaped.
  assert.equal(replaceText(`{"t": "Hello world"}`, "Hello world", 'Say "hi" \\o/', "src/content/a.json"), `{"t": "Say \\"hi\\" \\\\o/"}`);
  // Astro markup text: no tags, no expressions.
  assert.equal(replaceText(`<p class="x">Hello world</p>`, "Hello world", "a < b {x} & c", "src/pages/a.astro"), `<p class="x">a &lt; b &#123;x&#125; &amp; c</p>`);
  // An attribute: its quote.
  assert.equal(replaceText(`<img alt="Hello world">`, "Hello world", 'A "b"', "src/pages/a.astro"), `<img alt="A &quot;b&quot;">`);
  // Astro frontmatter and a JSX string: a JS string.
  assert.equal(replaceText(`---\nconst t = "Hello world";\n---\n<h1>{t}</h1>`, "Hello world", 'Say "hi"', "src/pages/a.astro"), `---\nconst t = "Say \\"hi\\"";\n---\n<h1>{t}</h1>`);
  assert.equal(replaceText("const t = `Hello world`;", "Hello world", "${x}`", "src/components/A.tsx"), "const t = `\\${x}\\``;");
  assert.equal(replaceText(`<A title="Hello world" />`, "Hello world", 'A "b"', "src/components/A.tsx"), `<A title="A &quot;b&quot;" />`);
  // Markdown and YAML keep the text as written.
  assert.equal(replaceText("# Hello world", "Hello world", "a < b", "src/content/a.md"), "# a < b");
});

test("text with a <br> matches, and a line break is written back as <br />", () => {
  const astro = `<p>Hello<br />big world</p>`;
  assert.equal(countText(astro, "Hello big world"), 1);
  assert.equal(replaceText(astro, "Hello\nbig world", "Hi\nthere", "src/pages/a.astro"), `<p>Hi<br />there</p>`);
  assert.equal(replaceText(`<p>Hello<br>world</p>`, "Hello world", "One line", "src/pages/a.astro"), `<p>One line</p>`);
  assert.equal(replaceText(`{"t": "Hello world"}`, "Hello world", "a\nb", "a.json"), `{"t": "a b"}`);
});

test("applyAnswer: the new content and the edits that made it, for the proposal's diff", () => {
  const target = `{"title": "Hallo Welt", "cta": "Los"}`;
  const answer = applyAnswer(target, 'Sure: {"edits": [{"search": "Hallo Welt", "replace": "Hallo zusammen"}, {"search": "", "replace": "x"}]}');
  assert.equal(answer.content, `{"title": "Hallo zusammen", "cta": "Los"}`);
  assert.deepEqual(answer.edits, [{ search: "Hallo Welt", replace: "Hallo zusammen" }]);
  assert.deepEqual(applyAnswer(target, '{"edits": []}'), { content: target, edits: [] });
  assert.throws(() => applyAnswer(target, "no json"), /not valid JSON/);
  assert.throws(() => applyAnswer(target, '{"edits": [{"search": "Nope", "replace": "x"}]}'), /not found/);
});

test("YAML values stay one valid string, quoted or plain", () => {
  const md = (line: string) => `---\n${line}\ndate: 1\n---\n\nHello world body`;
  const set = (line: string, to: string) => replaceText(md(line), "Hello there", to, "src/content/a.md");
  assert.equal(set('title: "Hello there"', 'Ali\'s "x" \\ y'), md('title: "Ali\'s \\"x\\" \\\\ y"'));
  assert.equal(set("title: 'Hello there'", "Ali's"), md("title: 'Ali''s'"));
  assert.equal(set("title: Hello there", "Ali's \"x\""), md("title: Ali's \"x\""));
  assert.equal(set("title: Hello there", "News: today"), md('title: "News: today"'));
  assert.equal(set("title: Hello there", '"Quoted" first'), md('title: "\\"Quoted\\" first"'));
  assert.equal(set("title: Hello there", "2026"), md('title: "2026"'));
  assert.equal(set("title: Say Hello there now", "a #b"), md('title: "Say a #b now"'));
  assert.equal(set("  - Hello there", "a: b"), md('  - "a: b"'));
  assert.equal(set("title: Hello there # note", "New"), md("title: New # note"));
  assert.equal(replaceText("name: Hello there", "Hello there", "a: b", "src/data/a.yml"), 'name: "a: b"');
  // The Markdown body is not YAML.
  assert.equal(replaceText(md("title: x"), "Hello world body", 'a: "b"', "src/content/a.md"), md("title: x").replace("Hello world body", 'a: "b"'));
});

test("a single-quoted YAML value is found by its displayed text and rewritten with doubled quotes", () => {
  const md = `---\ntitle: 'It''s here'\n---\n\nBody`;
  assert.equal(countText(md, "It's here", "src/content/a.md"), 1);
  assert.equal(countWholeText(md, "It's here", "src/content/a.md"), 1);
  const once = replaceText(md, "It's here", "It's there", "src/content/a.md")!;
  assert.equal(once, `---\ntitle: 'It''s there'\n---\n\nBody`);
  // The second edit finds what the first one wrote.
  assert.equal(replaceText(once, "It's there", "We're here", "src/content/a.md"), `---\ntitle: 'We''re here'\n---\n\nBody`);

  const yml = `title: 'It''s here'\nnote: 'It''s fine'`;
  assert.equal(countText(yml, "It's here", "src/data/a.yml"), 1);
  assert.equal(countWholeText(yml, "It's here", "src/data/a.yml"), 1);
  // No path (a JS/Astro file): the doubled quote is not a rendering of the text.
  assert.equal(countText(yml, "It's here"), 0);
  // Text in both frontmatter and body stays ambiguous.
  assert.equal(replaceText(`---\ntitle: Hello there\n---\n\nHello there`, "Hello there", "Bye", "src/content/a.md"), null);
  assert.equal(replaceText(`---\ntitle: 'It''s'\n---\n\nIt's`, "It's", "Bye", "src/content/a.md"), null);
});

test("synthetic: any title reads back from frontmatter as typed", () => {
  const bits = ["a", "Ali", " ", "'", '"', ":", ": ", "#", " #", "-", "[", "{", "&", "*", "!", "|", ">", "%", "@", "`", "\\", ",", "?", "1", "2026", "true", "null", "$&", "ğ", "—"];
  let seed = 7;
  const pick = () => bits[(seed = (seed * 48271) % 2147483647) % bits.length];
  for (let n = 0; n < 600; n++) {
    const text = Array.from({ length: 1 + (n % 6) }, pick).join("").replace(/\s+/g, " ").trim() || "x";
    for (const line of ['title: "Hello there"', "title: 'Hello there'", "title: Hello there"]) {
      const out = replaceText(`---\n${line}\n---\n`, "Hello there", text, "a.md")!;
      assert.equal(parseYaml(out.split("---")[1]).title, text, `${line} <- ${JSON.stringify(text)}: ${out}`);
    }
  }
});
