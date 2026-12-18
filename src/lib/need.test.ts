import { test } from "node:test";
import assert from "node:assert/strict";
import { answerWithFiles } from "./need.ts";

type A = { need?: string[]; edits?: string[] };
const run = async (replies: A[]) => {
  const asked: unknown[] = [];
  const [first, ...rest] = replies;
  const answer = await answerWithFiles<A>(first, async (need) => (asked.push(need), rest.shift() ?? null));
  return { answer, asked };
};

test("a second file request is answered too", async () => {
  const { answer, asked } = await run([{ need: ["a"] }, { need: ["b"] }, { edits: ["x"] }]);
  assert.deepEqual(answer, { edits: ["x"] });
  assert.deepEqual(asked, [["a"], ["b"]]);
});

test("edits win over a request, rounds are limited, nothing to give stops", async () => {
  assert.equal((await run([{ need: ["a"], edits: ["x"] }])).asked.length, 0);
  assert.equal((await run(Array.from({ length: 9 }, () => ({ need: ["a"] })))).asked.length, 3);
  assert.deepEqual((await run([{ need: ["a"] }])).answer, { need: ["a"] });
});
