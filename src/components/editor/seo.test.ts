import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, imagesOf, linksOf } from "./seo.ts";

test("links, images and words skip code", () => {
  const md = "See [docs](/docs) and [GH](https://github.com) or [home](https://example.com/a).\n![a](x.png) <img src=y.png>\n```\n[no](https://x.dev)\n```";
  assert.deepEqual(linksOf(md, "www.example.com"), { total: 3, internal: 2, external: 1 });
  assert.deepEqual(imagesOf(md), { total: 2, withAlt: 1 });
});

test("analyze scores and statuses", () => {
  const body = `## Intro\n${"astro paper words ".repeat(110)}[x](/x)`;
  const r = analyze({ title: "A".repeat(55), description: "", slug: "my-post", body, tags: ["astro"], updated: "2026-01-01", now: Date.parse("2026-06-01") });
  const by = Object.fromEntries(r.checks.map((c) => [c.label, c.status]));
  assert.equal(by.Title, "good");
  assert.equal(by.Description, "issue");
  assert.equal(by.Content, "good");
  assert.equal(by.Tags, "improve"); // ~33% density
  assert.equal(by["Image Alt Text"], "na");
  assert.equal(by["Last Updated"], "good");
  assert.equal(r.links.internal, 1);
  assert.ok(r.score > 0 && r.score < 100);
});
