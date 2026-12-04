import { test } from "node:test";
import assert from "node:assert/strict";

const { putReviews, sameShape } = await import("./sitecopy.ts");

test("the AI's texts must keep the template's layout", () => {
  const a = { hero: { title: "x" }, stats: [{ value: 12, label: "y" }], testimonials: { items: [{ name: "a" }] } };
  assert.ok(sameShape(a, { hero: { title: "z" }, stats: [{ value: 4, label: "w" }], testimonials: { items: [] } }, ["testimonials.items"]));
  assert.ok(!sameShape(a, { hero: { title: "z" }, stats: [], testimonials: { items: [] } }, ["testimonials.items"]));
  assert.ok(!sameShape(a, { hero: { title: 1 }, stats: [{ value: 4, label: "w" }], testimonials: { items: [] } }, ["testimonials.items"]));
  assert.ok(!sameShape(a, { hero: { title: "z", extra: "" }, stats: [{ value: 4, label: "w" }], testimonials: { items: [] } }, ["testimonials.items"]));
});

test("testimonials become the business's good Google reviews", () => {
  const b = { name: "K", category: "Diş kliniği", address: "", rating: "4.9", reviews: "120", userReviews: [{ rating: 5, when: "2 ay önce", text: "Harika" }, { rating: 2, when: "", text: "Kötü" }, { rating: 5, when: "", text: " " }] };
  const site = putReviews({ testimonials: { source: "Google yorumu", items: [{ name: "Elif" }] } }, b, [{ name: "Google kullanıcısı" }]);
  assert.deepEqual(site.testimonials.items, [{ name: "Google kullanıcısı", role: "2 ay önce", project: "Diş kliniği", quote: "Harika", rating: 5 }]);
  assert.deepEqual(putReviews({ testimonials: { source: "Google yorumu", items: [] } }, { ...b, userReviews: [] }).testimonials.items, []);
});

test("a typed-in business's prompt does not mention Google; a Maps one still does", async () => {
  const { facts, RULES } = await import("./sitecopy.ts");
  const own = { name: "Soğuk Servis", category: "Buzdolabı tamiri", address: "", rating: "", reviews: "", userReviews: [], categories: ["Buzdolabı tamiri", "Beyaz eşya"], description: "Aynı gün servis", manual: true };
  assert.doesNotMatch(facts(own) + RULES("tr", own), /Google/);
  assert.match(RULES("tr", own), /Do not invent facts/);
  const maps = { ...own, manual: undefined, rating: "4.8", reviews: "12" };
  assert.match(facts(maps), /Google rating: 4.8 from 12 reviews/);
  assert.match(RULES("tr", maps), /use the Google rating and review count/);
});
