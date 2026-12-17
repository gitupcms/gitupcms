import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILD_BLOCKS, BUILD_CURSORS, BUILD_ORDER, TEMPLATE_BLOCKS, activeProgress, blocksFor, creatingPercent, cursorPointFor, resolveBuildStep, sectionProgress, stageFor, stageForStep, typedText } from "./buildAnimation.ts";

test("API steps map to page sections", () => {
  assert.equal(stageForStep("repo", 2), "bar");
  assert.equal(stageForStep("copy", 10), "bar");
  assert.equal(stageForStep("writing", 20), "hero");
  assert.equal(stageForStep("writing", 40), "hero");
  assert.equal(stageForStep("writing", 52), "cards");
  assert.equal(stageForStep("writing", 90), "cards");
  assert.equal(stageForStep("upload", 92), "footer");
  assert.equal(stageFor("writing", 60), "cards");
});

test("unknown step falls back to the nearest reported percent range", () => {
  assert.equal(resolveBuildStep("mystery", 5), "repo");
  assert.equal(resolveBuildStep("mystery", 11), "copy");
  assert.equal(resolveBuildStep("mystery", 60), "writing");
  assert.equal(resolveBuildStep("mystery", 95), "upload");
  assert.equal(resolveBuildStep(undefined, 0), "repo");
  assert.equal(resolveBuildStep(undefined, 95), "upload");
  assert.equal(stageFor("mystery", 5), "bar");
  assert.equal(stageFor("mystery", 11), "bar");
  assert.equal(stageFor("mystery", 40), "hero");
  assert.equal(stageFor("mystery", 70), "cards");
  assert.equal(stageFor("mystery", 95), "footer");
});

test("sections complete with percent and reveal text like typing", () => {
  assert.equal(sectionProgress("bar", 2), 0);
  assert.equal(sectionProgress("bar", 10), 1);
  assert.equal(sectionProgress("hero", 15), 0);
  assert.equal(sectionProgress("hero", 32.5), 0.5);
  assert.equal(sectionProgress("hero", 50), 1);
  assert.equal(sectionProgress("cards", 50), 0);
  assert.equal(sectionProgress("cards", 91), 1);
  assert.equal(sectionProgress("footer", 91), 0);
  assert.equal(sectionProgress("footer", 100), 1);
  assert.equal(typedText("Hello world", 0), "");
  assert.equal(typedText("Hello world", 0.5), "Hello ");
  assert.equal(typedText("Hello world", 1), "Hello world");
  assert.equal(typedText("Hello world", -1), "");
  assert.equal(typedText("Hello world", 5), "Hello world");
  assert.equal(typedText("Hello world", sectionProgress("hero", 32.5)).length, Math.round("Hello world".length * 0.5));
});

test("cursors follow the active stage deterministically", () => {
  for (const track of BUILD_CURSORS) assert.ok(track.labelKey.startsWith("maps.live"));
  const copy = BUILD_CURSORS.find((c) => c.id === "copy")!;
  const seo = BUILD_CURSORS.find((c) => c.id === "seo")!;
  const ai = BUILD_CURSORS.find((c) => c.id === "ai")!;
  assert.equal(cursorPointFor(copy, "cards", BUILD_BLOCKS, 1).active, "hero");
  assert.deepEqual(cursorPointFor(seo, "hero", BUILD_BLOCKS, 3), cursorPointFor(seo, "hero", BUILD_BLOCKS, 3));
  assert.equal(cursorPointFor(ai, "cards", BUILD_BLOCKS, 0).active, "cards");
  assert.notDeepEqual(cursorPointFor(ai, "cards", BUILD_BLOCKS, 0), cursorPointFor(ai, "footer", BUILD_BLOCKS, 0));
  const point = cursorPointFor(copy, "hero", BUILD_BLOCKS, 0);
  assert.ok(point.x > BUILD_BLOCKS.hero.x && point.x < BUILD_BLOCKS.hero.x + BUILD_BLOCKS.hero.w);
  assert.ok(point.y > BUILD_BLOCKS.hero.y && point.y < BUILD_BLOCKS.hero.y + BUILD_BLOCKS.hero.h);
});

test("creatingPercent and activeProgress pick the live site, or 100 when all finished", () => {
  assert.equal(creatingPercent([]), 0);
  assert.equal(creatingPercent([{ state: "creating", percent: 10 }, { state: "creating", percent: 40 }]), 40);
  assert.equal(creatingPercent([{ state: "done" }, { state: "done" }]), 100);
  assert.equal(creatingPercent([{ state: "done" }, { state: "failed" }]), 0);
  assert.deepEqual(activeProgress([{ state: "creating", percent: 10, step: "copy" }, { state: "creating", percent: 60, step: "writing" }]), { percent: 60, step: "writing" });
  assert.deepEqual(activeProgress([{ state: "done" }, { state: "done" }]), { percent: 100, step: undefined });
  assert.deepEqual(activeProgress([{ state: "failed" }]), { percent: 0, step: undefined });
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
});
