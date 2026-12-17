import { test } from "node:test";
import assert from "node:assert/strict";
import { TEMPLATE_SELECTORS, activeCardIndex, cardReveal, mailHref, planContent, replaceBrandText, replaceBrandTyped, sectionReveal, telHref } from "./demoAnimate.ts";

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

test("every template has a card selector", () => {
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
