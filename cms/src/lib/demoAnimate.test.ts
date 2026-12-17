import { test } from "node:test";
import assert from "node:assert/strict";
import { TEMPLATE_SELECTORS, activeCardIndex, cardReveal, cursorAnchor, cursorPointInRect, mailHref, planContent, replaceBrandText, replaceBrandTyped, scaledRect, sectionReveal, telHref, type Rect } from "./demoAnimate.ts";

test("future sections stay faint, active and completed ones are visible", () => {
  assert.deepEqual(sectionReveal("bar", 2, false), { state: "future", opacity: 0.25, progress: 0 });
  assert.equal(sectionReveal("bar", 8, false).state, "active");
  assert.equal(sectionReveal("bar", 8, false).opacity, 1);
  assert.deepEqual(sectionReveal("hero", 50, false), { state: "complete", opacity: 1, progress: 1 });
  assert.deepEqual(sectionReveal("footer", 91, false), { state: "future", opacity: 0.25, progress: 0 });
  assert.equal(sectionReveal("footer", 100, false).state, "complete");
  for (const stage of ["bar", "hero", "cards", "footer"] as const) {
    assert.deepEqual(sectionReveal(stage, 0, true), { state: "done", opacity: 1, progress: 1 });
  }
});

test("cards reveal one after another and stay faint before the card stage", () => {
  assert.equal(cardReveal(0, 3, 45, false).opacity, 0.25);
  assert.equal(cardReveal(0, 3, 50, false).opacity, 0.25);
  const first = cardReveal(0, 3, 60, false);
  assert.ok(first.progress > 0 && first.opacity === 1);
  assert.equal(cardReveal(2, 3, 60, false).state, "future");
  assert.equal(cardReveal(1, 3, 90, false).state, "complete");
  assert.equal(cardReveal(2, 3, 100, true).opacity, 1);
  assert.equal(activeCardIndex(3, 50), 0);
  assert.equal(activeCardIndex(3, 70), 1);
  assert.equal(activeCardIndex(3, 90), 2);
  assert.equal(activeCardIndex(3, 100), 2);
  assert.equal(activeCardIndex(0, 50), -1);
});

test("owner content plan cleans blanks so missing values keep template copy", () => {
  const plan = planContent({ brand: "  Meridian  ", description: " Fix leaks ", services: [" Plumbing ", "", "Heating"], phone: "", email: " hello@x.test ", address: " 1 Road ", locales: ["en"] });
  assert.deepEqual(plan, { brand: "Meridian", category: "", description: "Fix leaks", services: ["Plumbing", "Heating"], phone: "", email: "hello@x.test", address: "1 Road" });
  assert.deepEqual(planContent(), { brand: "", category: "", description: "", services: [], phone: "", email: "", address: "" });
  assert.equal(telHref("+90 531 916 77 91"), "tel:+905319167791");
  assert.equal(telHref("(020) 7946-0958"), "tel:02079460958");
  assert.equal(mailHref("hello@x.test"), "mailto:hello@x.test");
});

test("cursor points stay inside the target rectangle and move with the track", () => {
  const rect: Rect = { x: 100, y: 200, width: 400, height: 120 };
  for (const id of ["ai", "copy", "design", "seo", "unknown"]) {
    const point = cursorPointInRect(rect, id, 1);
    assert.ok(point.x > rect.x && point.x < rect.x + rect.width, `${id} x inside`);
    assert.ok(point.y > rect.y && point.y < rect.y + rect.height, `${id} y inside`);
  }
  assert.notDeepEqual(cursorPointInRect(rect, "copy", 0), cursorPointInRect(rect, "design", 0));
  assert.deepEqual(cursorAnchor("missing"), { fx: 0.5, fy: 0.5 });
});

test("selection box scales with the preview panel and labels the real pixel size", () => {
  const box = scaledRect({ x: 20, y: 40, width: 640, height: 80 }, 0.5);
  assert.deepEqual(box, { left: 10, top: 20, width: 320, height: 40, label: "640 × 80" });
  assert.deepEqual(TEMPLATE_SELECTORS["dental-clinic-starter"], { cards: "#treatments a.block" });
  assert.ok(TEMPLATE_SELECTORS["startup-template"].cards);
  assert.ok(TEMPLATE_SELECTORS["repair-services-starter"].cards);
  assert.ok(TEMPLATE_SELECTORS["astro-tailwind-business-starter"].cards);
});

test("example brand inside template copy is replaced keeping capitalisation", () => {
  assert.equal(replaceBrandText("Meridian Plumbers. Built for London.", "Meridian Plumbers", "Ada Su"), "Ada Su. Built for London.");
  assert.equal(replaceBrandText("MERIDIAN PLUMBERS Limited", "Meridian Plumbers", "Ada Su"), "ADA SU Limited");
  assert.equal(replaceBrandText("meridian plumbers — home", "Meridian Plumbers", "Ada Su"), "ada su — home");
  assert.equal(replaceBrandText("Meridian Plumbers & Meridian Plumbers", "Meridian Plumbers", "Ada Su"), "Ada Su & Ada Su");
  assert.equal(replaceBrandText("No brand here", "", "Ada Su"), "No brand here");
  assert.equal(replaceBrandText("No brand here", "Meridian Plumbers", ""), "No brand here");
  assert.equal(replaceBrandTyped("Meridian Plumbers. Built for London.", "Meridian Plumbers", "Ada Su", 0.5).startsWith("Ada"), true);
  assert.equal(replaceBrandTyped("Meridian Plumbers. Built for London.", "Meridian Plumbers", "Ada Su", 0.5).endsWith(". Built for London."), true);
  assert.equal(replaceBrandTyped("Meridian Plumbers. Built for London.", "Meridian Plumbers", "Ada Su", 1), "Ada Su. Built for London.");
});
