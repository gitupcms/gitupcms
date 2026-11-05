import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEdit, countText, replaceText } from "./textedit.ts";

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
