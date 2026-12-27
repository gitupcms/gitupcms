import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { kitProblems, kitUsage } from "./uikit.ts";

const kit = ["button", "carousel", "accordion", "input"];
const add = (replace: string, search = "", path = "src/components/A.astro") => kitProblems([{ path, search, replace }], kit);

test("own JavaScript is found, structured data and moved code are not", () => {
  for (const s of ["<script>x()</script>", '<div class="a" onclick="x()">', "<Shorts client:load />", "<script is:inline src='x.js'></script>"]) assert.equal(add(s).script, true, s);
  for (const s of ['<script is:inline type="application/ld+json" set:html={x} />', "<p>on=ok</p>", "<Carousel controls />"]) assert.equal(add(s).script, false, s);
  assert.equal(add("<p/><script>x()</script>", "<script>x()</script>").script, false);
  assert.equal(add("<script>x()</script>", "", "src/ui/tabs/Tabs.astro").script, false);
});

test("hand-written markup is found only when the kit has the component", () => {
  assert.deepEqual(add('<button>a</button><div class="flex snap-x">').raw, ["button", "carousel"]);
  assert.deepEqual(add("<Button>a</Button><table>").raw, []);
  assert.deepEqual(add('<input type="hidden" name="a"><input type="email">').raw, ["input"]);
  assert.deepEqual(add('<button class="b">', '<button class="a">').raw, []);
  assert.deepEqual(kitProblems("x", kit), { script: false, raw: [] });
});

test("usage comes from the component's own comment", () => {
  const read = (f: string) => readFileSync(new URL(`../../apps/repair-services-starter/src/ui/${f}`, import.meta.url), "utf8");
  const carousel = kitUsage("carousel", read("carousel/index.ts"), read("carousel/Carousel.astro"));
  assert.match(carousel, /import \{ Carousel, CarouselSlide \} from "@\/ui\/carousel"[\s\S]*<Carousel controls>[\s\S]*labelPrev/);
  const button = kitUsage("button", read("button/index.ts"), read("button/Button.astro"));
  assert.match(button, /as="a"/);
  assert.doesNotMatch(button, /@bejamas|destructive/);
});
