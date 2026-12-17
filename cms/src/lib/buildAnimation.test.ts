import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILD_BLOCKS, BUILD_CURSORS, BUILD_ORDER, PREVIEW_FRAME, TEMPLATE_BLOCKS, activeProgress, blocksFor, cardProgress, creatingPercent, cursorPointFor, cursorVisibleFor, fillCards, previewText, resolveBuildStep, sectionProgress, stageFor, stageForStep, typedText } from "./buildAnimation.ts";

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

test("cursors follow the active stage deterministically and stay inside it", () => {
  for (const track of BUILD_CURSORS) assert.ok(track.labelKey.startsWith("maps.live"));
  const copy = BUILD_CURSORS.find((c) => c.id === "copy")!;
  const seo = BUILD_CURSORS.find((c) => c.id === "seo")!;
  const design = BUILD_CURSORS.find((c) => c.id === "design")!;
  const ai = BUILD_CURSORS.find((c) => c.id === "ai")!;
  assert.equal(cursorPointFor(copy, "cards", BUILD_BLOCKS, 1).active, "cards");
  assert.equal(cursorPointFor(ai, "cards", BUILD_BLOCKS, 0).active, "cards");
  assert.notDeepEqual(cursorPointFor(ai, "cards", BUILD_BLOCKS, 0), cursorPointFor(ai, "footer", BUILD_BLOCKS, 0));
  for (const track of BUILD_CURSORS) {
    for (const stage of BUILD_ORDER) {
      const point = cursorPointFor(track, stage, BUILD_BLOCKS, 2);
      const b = BUILD_BLOCKS[stage];
      assert.equal(point.active, stage);
      assert.ok(point.x > b.x && point.x < b.x + b.w, `${track.id} x in ${stage}`);
      assert.ok(point.y > b.y && point.y < b.y + b.h, `${track.id} y in ${stage}`);
    }
  }
});

test("each cursor only shows on the sections it edits", () => {
  const visible = (stage: "bar" | "hero" | "cards" | "footer") => BUILD_CURSORS.filter((c) => cursorVisibleFor(c, stage)).map((c) => c.id).sort();
  assert.deepEqual(visible("bar"), ["ai", "copy", "seo"]);
  assert.deepEqual(visible("hero"), ["ai", "copy", "design", "seo"]);
  assert.deepEqual(visible("cards"), ["ai", "copy", "design"]);
  assert.deepEqual(visible("footer"), ["ai", "copy"]);
});

test("cards fill one after another as the cards fraction grows", () => {
  const at = (fraction: number) => [0, 1, 2].map((i) => cardProgress(i, 3, fraction));
  assert.deepEqual(at(0), [0, 0, 0]);
  assert.deepEqual(at(0.2).map((v) => v > 0), [true, false, false]);
  assert.deepEqual(at(0.5).map((v) => v > 0), [true, true, false]);
  assert.deepEqual(at(1), [1, 1, 1]);
  for (const fraction of [0.1, 0.4, 0.7]) {
    const values = at(fraction);
    assert.ok(values[0] >= values[1] && values[1] >= values[2]);
  }
  assert.equal(cardProgress(0, 3, 1 / 3), 1);
  assert.ok(cardProgress(1, 3, 1 / 3) < 1);
  assert.equal(cardProgress(0, 0, 0.5), 0);
});

test("owner content wins and missing values fall back to the template's example copy", () => {
  assert.deepEqual(previewText("Acme", "Startup"), { value: "Acme", fallback: "Startup", text: "Acme", placeholder: false });
  assert.deepEqual(previewText("  ", "Startup"), { value: undefined, fallback: "Startup", text: "Startup", placeholder: true });
  assert.equal(previewText(undefined, "Startup").placeholder, true);
  const fallback = [{ title: "Plumbing", text: "p" }, { title: "Heating", text: "h" }, { title: "Electrics", text: "e" }];
  const cards = fillCards(["Boilers"], fallback);
  assert.equal(cards.length, 3);
  assert.equal(cards[0].title.value, "Boilers");
  assert.equal(cards[0].placeholder, false);
  assert.equal(cards[1].title.value, undefined);
  assert.equal(cards[1].title.fallback, "Heating");
  assert.equal(cards[1].placeholder, true);
  assert.deepEqual(fillCards([], fallback).map((c) => c.title.fallback), ["Plumbing", "Heating", "Electrics"]);
  assert.equal(fillCards(["A", "B", "C", "D"], fallback).length, 3);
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
    for (const id of BUILD_ORDER) {
      const b = blocks[id];
      assert.equal(b.size, `${Math.round((b.w / 100) * PREVIEW_FRAME.width)} × ${Math.round((b.h / 100) * PREVIEW_FRAME.height)}`);
    }
  }
  assert.equal(blocksFor("missing-template").blocks, BUILD_BLOCKS);
  assert.equal(blocksFor(null).blocks, BUILD_BLOCKS);
  assert.equal(blocksFor(undefined).blocks, BUILD_BLOCKS);
});
