import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILD_CURSORS, activeProgress, cardProgress, creatingPercent, cursorVisibleFor, fillCards, resolveBuildStep, sectionProgress, stageFor, stageForStep, typedText } from "./buildAnimation.ts";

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

test("cursors only show on the sections they edit", () => {
  for (const track of BUILD_CURSORS) assert.ok(track.labelKey.startsWith("maps.live"));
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

test("owner services fill the first cards and missing slots fall back to example copy", () => {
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
