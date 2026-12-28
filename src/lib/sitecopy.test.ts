import { test } from "node:test";
import assert from "node:assert/strict";

const { putReviews, sameShape, splitTexts, repairJson } = await import("./sitecopy.ts");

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
  // An existing site rewritten for a new business keeps its own testimonials.
  assert.deepEqual(putReviews({ testimonials: { items: [{ name: "Elif" }] } }, { ...b, userReviews: [], keepReviews: true }).testimonials.items, [{ name: "Elif" }]);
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

test("long site texts go to the AI in parts that join back in order", () => {
  const texts = { hero: "a".repeat(30), nav: "b".repeat(30), faq: "c".repeat(100), footer: "d" };
  const parts = splitTexts(texts, 70);
  assert.deepEqual(parts.map(Object.keys), [["hero", "nav"], ["faq"], ["footer"]]);
  assert.deepEqual(Object.keys(Object.assign({}, ...parts)), Object.keys(texts));
  assert.deepEqual(splitTexts({}), []);
});

test("broken AI JSON: bare quotes inside texts and stray backslashes are repaired", () => {
  assert.deepEqual(JSON.parse(repairJson('{"a": "Biz "Buz Doktor" ekibiyiz", "b": ["x"]}')), { a: 'Biz "Buz Doktor" ekibiyiz', b: ["x"] });
  assert.deepEqual(JSON.parse(repairJson('{"p": "C:\\yol \\"ok\\" \\n"}')), { p: 'C:\\yol "ok" \n' });
  const fine = '{"a": {"b": "c"}, "d": [1, "e"]}';
  assert.equal(repairJson(fine), fine);
});

test("another locale's service page is its twin's service: same sub-service count, twin's icon, image and order", async () => {
  const { checkEntries } = await import("./sitecopy.ts");
  const f = "/s/src/content/services/ar/a.md";
  const page = (fm: string) => `---\n${fm}\n---\nBody\n`;
  const original = { [f]: page('title: "t"\norder: 1\nicon: "x"\nsubs:\n  - "a"\n  - "b"') };
  const twins = { "a.md": page('title: "Format"\norder: 3\nicon: "disk"\nsubs:\n  - "Windows"\n  - "Yedek"') };
  const good = page('title: "فورمات"\norder: 7\nicon: "other"\nsubs:\n  - "ويندوز"\n  - "نسخ"');
  assert.deepEqual(checkEntries([f], original, { "1.md": good }, twins), [page('title: "فورمات"\norder: 3\nicon: "disk"\nsubs:\n  - "ويندوز"\n  - "نسخ"')]);
  assert.throws(() => checkEntries([f], original, { "1.md": page('title: "x"\norder: 1\nicon: "x"\nsubs:\n  - "only"') }, twins), /sub-services/);
  assert.throws(() => checkEntries([f], original, { "1.md": page('title: "x"\norder: 1\nsubs:\n  - "a"\n  - "b"') }, twins), /frontmatter/);
  assert.equal(checkEntries(["/s/src/content/posts/ar/p.md"], { "/s/src/content/posts/ar/p.md": page('title: "p"') }, { "1.md": page('title: "q"') }, twins)[0], page('title: "q"'));
});

test("a page keeps its own urlSlug, or none, whatever the AI does with it", async () => {
  const { checkEntries } = await import("./sitecopy.ts");
  const page = (fm: string, body = "Text\n\n---\n\nurlSlug: in the text\n") => `---\n${fm}\n---\n\n${body}`;
  const f = "src/content/posts/en/a.md";
  const check = (own: string, answer: string) => checkEntries([f], { [f]: page(own) }, { "1.md": page(answer) })[0];
  assert.equal(check('title: "A"\nimage: "x"', 'title: "B"\nurlSlug: "tr-slug"\nimage: "x"'), page('title: "B"\nimage: "x"'));
  assert.equal(check('title: "A"\nimage: "x"', 'title: "B"\nimage: "x"'), page('title: "B"\nimage: "x"'));
  assert.equal(check('title: "A"\nurlSlug: "a"\nimage: "x"', 'title: "B"\nimage: "x"'), page('title: "B"\nurlSlug: "a"\nimage: "x"'));
  assert.throws(() => check('title: "A"', 'title: "B"\nextra: 1'), /frontmatter/);
});
