import { test } from "node:test";
import assert from "node:assert/strict";
import { countImageRefs, imageFileOf, swapImageRef } from "./imageref.ts";

const paths = ["src/assets/site-images/images/about.webp", "src/assets/hero.png", "public/images/logo.svg", "src/pages/index.astro"];

test("imageFileOf: dev, build and public URLs", () => {
  const fs = encodeURIComponent("/@fs/home/x/previews/site/src/assets/site-images/images/about.webp?origWidth=1200&origFormat=webp");
  assert.equal(imageFileOf(paths, `http://localhost:4321/_image?href=${fs}&w=800&f=webp`), "src/assets/site-images/images/about.webp");
  assert.equal(imageFileOf(paths, "http://localhost:4321/src/assets/hero.png?t=1"), "src/assets/hero.png");
  assert.equal(imageFileOf(paths, "https://example.com/_astro/hero.Bx3k_Z1abc.webp"), "src/assets/hero.png");
  assert.equal(imageFileOf(paths, "https://example.com/images/logo.svg"), "public/images/logo.svg");
  assert.equal(imageFileOf(paths, "https://example.com/images/missing.png"), null);
});

test("swapImageRef: the file name in code, not inside other names", () => {
  const src = `<SiteImage src="/images/about.webp" />\nimport hero from '../assets/about.webp'\nconst x = "my-about.webp"\nimage: ./about.webp?w=1`;
  assert.equal(countImageRefs(src, "about.webp"), 3);
  assert.equal(swapImageRef(`a("/x/about.webp")`, "about.webp", "$&.webp"), `a("/x/$&.webp")`);
  assert.equal(swapImageRef(`<SiteImage src="/images/about.webp" />`, "about.webp", "team.webp"), `<SiteImage src="/images/team.webp" />`);
});
