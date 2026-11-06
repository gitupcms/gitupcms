import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEdit, countText, countWholeText, replaceText, textSources } from "./textedit.ts";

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
