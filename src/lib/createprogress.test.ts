import { test } from "node:test";
import assert from "node:assert/strict";

const { createPercent, endCreateProgress, getCreateProgress, setCreateProgress, validProgressId } = await import("./createprogress.ts");

test("the bar only moves forward through the steps, the AI texts in between", () => {
  const steps = [createPercent("repo"), createPercent("copy"), createPercent("writing", 0, 4), createPercent("writing", 2, 4), createPercent("writing", 4, 4), createPercent("photos"), createPercent("photos", 5, 5), createPercent("upload")];
  assert.deepEqual(steps, [2, 10, 15, 46, 77, 78, 91, 92]);
  assert.equal(createPercent("writing", 9, 4), 77);
  assert.equal(createPercent("writing", 0, 0), 15);
});

test("progress belongs to the user who started it and is forgotten later", async () => {
  setCreateProgress(1, "abcdefgh-1", 40, "writing");
  assert.deepEqual(getCreateProgress(1, "abcdefgh-1"), { percent: 40, step: "writing" });
  assert.equal(getCreateProgress(2, "abcdefgh-1"), null);
  endCreateProgress(1, "abcdefgh-1", 5);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(getCreateProgress(1, "abcdefgh-1"), null);
});

test("progress ids are UUID-like strings", () => {
  assert.ok(validProgressId(crypto.randomUUID()));
  assert.ok(!validProgressId("short"));
  assert.ok(!validProgressId("a/b\u0000cdefgh"));
  assert.ok(!validProgressId(42));
});
