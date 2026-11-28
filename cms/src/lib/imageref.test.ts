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

test("a built file is matched against src images only, and no reference counts as 0", () => {
  assert.equal(imageFileOf(["public/hero.png"], "https://example.com/_astro/hero.Bx3k.webp"), null);
  assert.equal(imageFileOf(["src/a/hero.png", "src/b/hero.jpg"], "https://example.com/_astro/hero.Bx3k.webp"), null);
  assert.equal(countImageRefs("nothing here", "about.webp"), 0);
});

test("imageFileOf: image files only, the longest match, _image under a base path, bad URLs", () => {
  assert.equal(imageFileOf(["src/a.png.txt"], "/src/a.png.txt"), null);
  assert.equal(imageFileOf(["src/pages/index.astro"], "/src/pages/index.astro"), null);
  assert.equal(imageFileOf(["src/x.jpg"], "/src/x.jpg"), "src/x.jpg");
  assert.equal(imageFileOf(["assets/hero.png", "src/assets/hero.png"], "/src/assets/hero.png"), "src/assets/hero.png");
  assert.equal(imageFileOf(["src/assets/hero.png", "assets/hero.png"], "/src/assets/hero.png"), "src/assets/hero.png");
  assert.equal(imageFileOf(paths, "http://localhost/base/_image?href=%2Fsrc%2Fassets%2Fhero.png"), "src/assets/hero.png");
  assert.equal(imageFileOf(paths, "http://localhost/_image"), null);
  assert.equal(imageFileOf(["src/hero.png"], "/_astro/hero.abc/more"), null);
  assert.equal(imageFileOf(paths, "http://[bad"), null);
});

test("with the image's path, a same-named image in another folder is left alone", () => {
  const src = `<img src="/a/hero.webp"><img src="/b/hero.webp">\nimport h from '@/assets/hero.webp'\nimport k from "../../assets/hero.webp"\n![x](./hero.webp)`;
  assert.equal(countImageRefs(src, "hero.webp"), 5);
  assert.equal(countImageRefs(src, "hero.webp", "public/a/hero.webp"), 2);
  assert.equal(swapImageRef(src, "hero.webp", "new.webp", "public/a/hero.webp"), src.replace("/a/hero.webp", "/a/new.webp").replace("./hero.webp", "./new.webp"));
  assert.equal(countImageRefs(src, "hero.webp", "src/assets/hero.webp"), 3);
  assert.equal(countImageRefs(`"https://cdn.example.com/a/hero.webp"`, "hero.webp", "public/a/hero.webp"), 0);
});
