import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify, toFieldValue, toRepoPath } from "./paths.ts";

test("image paths", () => {
  assert.equal(toFieldValue("public/images/a.png", "src/content/blog/x.md"), "/images/a.png");
  assert.equal(toFieldValue("src/assets/a.png", "src/content/blog/x.md"), "../../assets/a.png");
  assert.equal(toFieldValue("src/content/blog/a.png", "src/content/blog/x.md"), "./a.png");
  assert.equal(toRepoPath("/images/a.png", "src/content/blog/x.md"), "public/images/a.png");
  assert.equal(toRepoPath("../../assets/a.png", "src/content/blog/x.md"), "src/assets/a.png");
  assert.equal(toRepoPath("https://x.com/a.png", "src/content/blog/x.md"), null);
});

test("slugify", () => {
  assert.equal(slugify("Çılgın Şehir Güzeli!"), "cilgin-sehir-guzeli");
});
