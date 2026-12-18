import { test } from "node:test";
import assert from "node:assert/strict";
import { imageUrl, ldJson } from "../../apps/astro-tailwind-business-starter/src/lib/schema.ts";

test("ldJson: adds @context and escapes < so the script cannot close itself", () => {
  const json = ldJson({ "@type": "BlogPosting", headline: "</script><b>" });
  assert.equal(json.includes("<"), false);
  assert.equal(JSON.parse(json)["@context"], "https://schema.org");
  assert.equal(JSON.parse(json)["@type"], "BlogPosting");
  assert.equal(JSON.parse(json).headline, "</script><b>");
});

test("imageUrl: a path that is not a built asset becomes an absolute address", () => {
  assert.equal(imageUrl("/images/missing.webp", "https://example.com"), "https://example.com/images/missing.webp");
  assert.equal(imageUrl("/images/missing.webp", new URL("https://example.com/blog/post/")), "https://example.com/images/missing.webp");
});
