import { test } from "node:test";
import assert from "node:assert/strict";
import { addsBeside, placementError } from "./placement.ts";

const p = '<p class="lead">Have a question?</p>';

test("an in-place change or no placement is never refused", () => {
  assert.equal(placementError(p, '<p class="lead">Have a question?!</p>', "after"), null);
  assert.equal(placementError(p, `<a href="/">Home</a>${p}`, undefined), null);
  assert.equal(placementError(p, "", "before"), null);
});

test("an addition must land on the chosen side of the selected element", () => {
  assert.equal(placementError(p, `${p}<a href="/">Home</a>`, "after"), null);
  assert.equal(placementError(p, `<a href="/">Home</a>\n${p}`, "before"), null);
  assert.match(placementError(p, `<a href="/">Home</a>${p}`, "after")!, /right after the selected <p>/);
  assert.match(placementError(p, `${p}<a href="/">Home</a>`, "before")!, /right before/);
});

test("the selected element is found by its text among siblings with the same tag", () => {
  assert.equal(placementError(p, `${p}<p>New line</p>`, "after"), null);
  assert.ok(placementError(p, `<p>New line</p>${p}`, "after"));
  // Changed text, but the only <p>: still recognised.
  assert.ok(placementError(p, `<a>Home</a><p>Any question?</p>`, "after"));
});

test("addsBeside tells an addition next to the element from an in-place change", () => {
  assert.equal(addsBeside(p, '<p class="lead font-bold">Have a question?</p>'), false);
  assert.equal(addsBeside(p, `${p}\n<a href="/">Home</a>`), true);
  assert.equal(addsBeside(p, ""), false);
});
