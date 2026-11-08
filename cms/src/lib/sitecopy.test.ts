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
