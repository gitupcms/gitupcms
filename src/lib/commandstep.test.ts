import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAsk } from "./commandstep.ts";

test("the AI's questions: checked, at most three, with a hint for the answer box", () => {
  assert.deepEqual(parseAsk([{ question: "Which videos?", placeholder: "https://youtube.com/shorts/…" }]), [{ question: "Which videos?", why: undefined, options: undefined, allow_multiple: false, placeholder: "https://youtube.com/shorts/…", several: true }]);
  assert.equal(parseAsk([{ question: "Your place on the map?", placeholder: "https://maps.app.goo.gl/…", several: false }])[0].several, undefined);
  assert.equal(parseAsk([{ question: "Which videos?", placeholder: "https://youtu.be/…", options: ["One", "All"] }])[0].options, undefined);
  assert.equal(parseAsk([{ question: "Which plan?", options: ["One", "All"] }])[0].options?.length, 2);
  assert.equal(parseAsk([1, 2, 3, 4].map((n) => ({ question: `Q${n}` }))).length, 3);
  assert.deepEqual(parseAsk([{ question: " " }, null, "x"]), []);
  assert.deepEqual(parseAsk("no"), []);
});
