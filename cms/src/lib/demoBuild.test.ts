import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE_SPEED, TAIL, advanceFront, demoUrl, followScroll, mediaPhase, sizeLabel, spanFor, splitTyped, unitProgress, wanderPoint } from "./demoBuild.ts";

const run = (seconds: number, total: number, percent: number, done = false, start = 0) => {
  let front = start;
  for (let i = 0; i < seconds * 60; i++) front = advanceFront(front, 1 / 60, total, percent, done);
  return front;
};

test("front moves at a steady pace and never goes backwards", () => {
  const one = advanceFront(0, 1, 200, 50, false);
  assert.ok(one >= BASE_SPEED, "catches up when the build is ahead");
  assert.equal(advanceFront(30, 0.016, 200, 0, false) >= 30, true);
  assert.equal(advanceFront(10, 0, 200, 50, false), 10);
});

test("front stays near the reported progress until the build is done", () => {
  const total = 200;
  const lead = Math.max(4, total * 0.03);
  const stalled = run(60, total, 10);
  assert.ok(stalled <= total * 0.1 + lead + 1e-9, "never runs far ahead of the real build");
  assert.ok(stalled > total * 0.1, "keeps moving past the reported point a little");
  assert.ok(stalled < total + TAIL, "does not finish before the build does");
});

test("a fresh build starts at the top and stays there at low percent", () => {
  const total = 300;
  const atZero = run(30, total, 0);
  assert.ok(atZero <= total * 0.03 + 1e-9);
  assert.ok(atZero > 0);
  const atTwo = run(30, total, 2);
  assert.ok(atTwo <= total * 0.02 + total * 0.03 + 1e-9);
  const jumped = run(1, total, 15);
  assert.ok(jumped <= 12 + 1e-9);
});

test("done rushes the rest of the page within about a second", () => {
  const total = 300;
  assert.equal(run(1.5, total, 40, true, 20), total + TAIL);
  assert.equal(advanceFront(total + TAIL, 1, total, 100, true), total + TAIL);
});

test("element progress, spans and typed text split", () => {
  assert.equal(unitProgress(0, 3, 2), 0);
  assert.equal(unitProgress(4, 3, 2), 0.5);
  assert.equal(unitProgress(9, 3, 2), 1);
  assert.ok(spanFor("text", 300) > spanFor("text", 10));
  assert.ok(spanFor("text", 10_000) <= TAIL);
  assert.ok(spanFor("media") > spanFor("box"));
  assert.deepEqual(splitTyped([5, 3, 4], 7), [5, 2, 0]);
  assert.deepEqual(splitTyped([5, 3], 0), [0, 0]);
  assert.deepEqual(splitTyped([5, 3], 99), [5, 3]);
  assert.equal(sizeLabel(1167.6, 649.2), "1168 × 649");
});

test("media shows a placeholder first, then the image fades in", () => {
  assert.deepEqual(mediaPhase(0.2), { placeholder: 1, image: 0 });
  const mid = mediaPhase(0.775);
  assert.ok(Math.abs(mid.image - 0.5) < 1e-9 && Math.abs(mid.placeholder - 0.5) < 1e-9);
  assert.deepEqual(mediaPhase(1), { placeholder: 0, image: 1 });
});

test("scroll follows a building element only when it leaves the viewport", () => {
  assert.equal(followScroll(0, 241, 780, 930, 5000), 0);
  assert.equal(followScroll(0, 900, 1000, 720, 5000), 1000 - 648);
  assert.equal(followScroll(2000, 500, 600, 720, 5000), 500 - 216);
  assert.equal(followScroll(0, 1000, 3000, 720, 5000), 1000 - 216);
  assert.equal(followScroll(0, 241, 1100, 860, 5000), 0);
  assert.equal(followScroll(0, 10, 20, 720, 5000), 0);
  assert.equal(followScroll(0, 9000, 9100, 720, 5000), 5000);
});

test("idle cursors drift on different loops around the build area", () => {
  const a = wanderPoint(0, 2, 600, 400);
  const b = wanderPoint(1, 2, 600, 400);
  assert.notDeepEqual(a, b);
  assert.ok(Math.abs(a.x - 600) <= 280 && Math.abs(a.y - 400) <= 150);
  assert.notDeepEqual(wanderPoint(0, 2, 600, 400), wanderPoint(0, 3, 600, 400));
});

test("demo URL follows the chosen default locale and falls back to the base demo", () => {
  const languages = ["en", "de", "tr"];
  assert.equal(demoUrl("dental-clinic-starter", "tr", languages), "/demo/dental-clinic-starter/tr/index.html");
  assert.equal(demoUrl("dental-clinic-starter", "en", languages), "/demo/dental-clinic-starter/index.html");
  assert.equal(demoUrl("dental-clinic-starter", "tr"), "/demo/dental-clinic-starter/tr/index.html");
  assert.equal(demoUrl("dental-clinic-starter", "fr", languages), "/demo/dental-clinic-starter/index.html");
  assert.equal(demoUrl("dental-clinic-starter", "", languages), "/demo/dental-clinic-starter/index.html");
  assert.equal(demoUrl("dental-clinic-starter", "TR", languages), "/demo/dental-clinic-starter/tr/index.html");
});
