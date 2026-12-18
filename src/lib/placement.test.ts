import { test } from "node:test";
import assert from "node:assert/strict";
import { addsBeside, placementError, renderingComponents } from "./placement.ts";

const p = '<p class="lead">Have a question?</p>';

test("an in-place change or no placement is never refused", () => {
  assert.equal(placementError(p, '<p class="lead">Have a question?!</p>', "after"), null);
  assert.equal(placementError(p, `<a href="/">Home</a>${p}`, undefined), null);
  assert.equal(placementError(p, "", "before"), null);
});

test("an addition must land on the chosen side of the selected element", () => {
  assert.equal(placementError(p, `${p}<a href="/">Home</a>`, "after"), null);
  assert.equal(placementError(p, `<a href="/">Home</a>\n${p}`, "before"), null);
  assert.match(placementError(p, `<a href="/">Home</a>${p}`, "after")!, /right after the selected <p>/);
  assert.match(placementError(p, `${p}<a href="/">Home</a>`, "before")!, /right before/);
});

test("the selected element is found by its text among siblings with the same tag", () => {
  assert.equal(placementError(p, `${p}<p>New line</p>`, "after"), null);
  assert.ok(placementError(p, `<p>New line</p>${p}`, "after"));
  // Changed text, but the only <p>: still recognised.
  assert.ok(placementError(p, `<a>Home</a><p>Any question?</p>`, "after"));
});

test("addsBeside tells an addition next to the element from an in-place change", () => {
  assert.equal(addsBeside(p, '<p class="lead font-bold">Have a question?</p>'), false);
  assert.equal(addsBeside(p, `${p}\n<a href="/">Home</a>`), true);
  assert.equal(addsBeside(p, ""), false);
});

test("renderingComponents finds the imported component that can render the selected element", () => {
  const hero = ["src/components/InternalHero.astro", "<section><p>{eyebrow}</p><h1>{title}</h1></section>"] as [string, string];
  const form = ["src/components/ProjectForm.astro", "<form><h2>Send</h2></form>"] as [string, string];
  const layout = ["src/layouts/Layout.astro", "<header><h1 class='sr-only'>Site</h1></header><slot /><footer><h1>A</h1></footer>"] as [string, string];
  assert.deepEqual(renderingComponents([layout, form, hero], "<h1>Contact</h1>", "Contact"), ["src/components/InternalHero.astro", "src/layouts/Layout.astro"]);
  assert.deepEqual(renderingComponents([hero, form], '<h2 class="x">Send</h2>', "Send"), ["src/components/ProjectForm.astro"]);
  assert.deepEqual(renderingComponents([hero], "Contact", "Contact"), []);
  // Text from a variable: the component with the element's class list wins over one with fewer such tags.
  const footer = ["src/components/SiteFooter.astro", '<a href="/">x</a><a href="/">y</a><a href={contactHref}\n  class="mt-8 inline-flex rounded-full border">{t.actions?.contact}</a>'] as [string, string];
  const cta = ["src/components/Cta.astro", '<a href="/">Call</a>'] as [string, string];
  assert.deepEqual(renderingComponents([cta, footer], '<a href="/tr/iletisim/" class="mt-8 inline-flex rounded-full border">Bize ulaşın</a>', "Bize ulaşın")[0], "src/components/SiteFooter.astro");
  // Same bare markup in two files: the ancestor's class list decides.
  const header = ["src/components/SiteHeader.astro", '<a class="flex items-center gap-2 bg-brand px-4">\n<bdi dir="ltr">{s.phone}</bdi></a><bdi>{x}</bdi>'] as [string, string];
  const detail = ["src/components/DetailPage.astro", '<a class="rounded-full bg-red-600"><bdi dir="ltr">{s.phone}</bdi></a>'] as [string, string];
  assert.equal(renderingComponents([detail, header], '<bdi dir="ltr">020 7946 0958</bdi>', "020 7946 0958", ["flex items-center gap-2 bg-brand px-4", "top bar"])[0], "src/components/SiteHeader.astro");
});
