import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILD_BLOCKS, BUILD_CURSORS, BUILD_ORDER, MOVE_FRACTION, SEGMENT_MS, TEMPLATE_BLOCKS, blocksFor, creatingPercent, cursorPoint, cursorState, revealProgress } from "./buildAnimation.ts";

test("blocks reveal one after another and clamp", () => {
  assert.equal(revealProgress(0, 0), 0);
  assert.equal(revealProgress(0, 10_000), 1);
  assert.ok(revealProgress(1, 200 + 450 + 210) > 0);
  assert.equal(revealProgress(2, 200 + 450 + 10), 0);
  assert.equal(BUILD_ORDER.length, Object.keys(BUILD_BLOCKS).length);
});

test("cursor rests on its block, then moves smoothly to the next", () => {
  const track = BUILD_CURSORS[0];
  const rest = cursorState(track, SEGMENT_MS * 2 + SEGMENT_MS * 0.5);
  assert.equal(rest.move, 1);
  assert.equal(rest.active, rest.to);
  const moving = cursorState(track, SEGMENT_MS * 2 + (MOVE_FRACTION * SEGMENT_MS) / 2);
  assert.equal(moving.active, moving.from);
  assert.ok(moving.move > 0 && moving.move < 1);
  const mid = cursorPoint(track, SEGMENT_MS * 2 + (MOVE_FRACTION * SEGMENT_MS) / 2);
  assert.equal(mid.active, moving.from);
});

test("each cursor has a translated label key and visits every block", () => {
  for (const c of BUILD_CURSORS) {
    assert.ok(c.labelKey.startsWith("maps.live"));
    assert.deepEqual([...c.blocks].sort(), [...BUILD_ORDER].sort());
  }
});

test("creatingPercent picks the live site, or 100 when all finished", () => {
  assert.equal(creatingPercent([]), 0);
  assert.equal(creatingPercent([{ state: "creating", percent: 10 }, { state: "creating", percent: 40 }]), 40);
  assert.equal(creatingPercent([{ state: "done" }, { state: "done" }]), 100);
  assert.equal(creatingPercent([{ state: "done" }, { state: "failed" }]), 0);
});

test("blocksFor picks template-specific blocks and falls back to the skeleton", () => {
  for (const [id, expected] of Object.entries(TEMPLATE_BLOCKS)) {
    const { blocks, order } = blocksFor(id);
    assert.deepEqual(blocks, { ...BUILD_BLOCKS, ...expected });
    assert.deepEqual(order, BUILD_ORDER);
    assert.notDeepEqual(blocks, BUILD_BLOCKS);
  }
  assert.equal(blocksFor("missing-template").blocks, BUILD_BLOCKS);
  assert.equal(blocksFor(null).blocks, BUILD_BLOCKS);
  assert.equal(blocksFor(undefined).blocks, BUILD_BLOCKS);
  const track = BUILD_CURSORS[0];
  const t = SEGMENT_MS * 2 + SEGMENT_MS * 0.5;
  const generic = cursorPoint(track, t, 0);
  const custom = cursorPoint(track, t, 0, blocksFor("startup-template").blocks);
  assert.notDeepEqual(custom, generic);
});
