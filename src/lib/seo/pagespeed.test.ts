import { test } from "node:test";
import assert from "node:assert/strict";
import { batches, cacheKey, insightPrompt, insightsFor, makeCache, maskKey, parsePageSpeed, scanNote, type PsInsight } from "./pagespeed.ts";

test("parsePageSpeed reads scores, passing audits left out, worst insights first", () => {
  const json = {
    lighthouseResult: {
      categories: {
        performance: { id: "performance", score: 0.62 },
        accessibility: { id: "accessibility", score: 0.95 },
        "best-practices": { id: "best-practices", score: 1 },
        seo: { id: "seo", score: 0.5 },
      },
      audits: {
        "render-blocking-resources": {
          title: "Eliminate render-blocking resources",
          description: "Start [rendering](https://x.y) the page.",
          score: 0.33,
          displayValue: "1.2 s",
          details: {
            headings: [{ key: "wastedMs", valueType: "ms" }],
            items: [
              { url: "https://ex.com/small.css", wastedMs: 200 },
              { url: "https://ex.com/big.css", wastedMs: 900 },
            ],
          },
        },
        "unused-css": { title: "Reduce unused CSS", description: "Drop `dead` rules.", score: 0.5, displayValue: "40 KB", details: { items: [{ url: "https://ex.com/a.css" }] } },
        "color-contrast": { title: "Contrast", description: "Too low.", score: 0.95, details: { items: [] } },
        "passed-audit": { title: "Passed", description: "", score: 1 },
        "no-score": { title: "Manual", description: "", score: null },
        "not-applicable": { title: "N/A", description: "", score: 0, scoreDisplayMode: "notApplicable" },
      },
    },
  };
  const r = parsePageSpeed(json);
  assert.deepEqual(r.scores, { performance: 62, accessibility: 95, bestPractices: 100, seo: 50 });
  assert.equal(r.agentic, null);
  assert.deepEqual(r.insights.map((i) => [i.id, i.severity]), [
    ["render-blocking-resources", "bad"],
    ["unused-css", "medium"],
    ["color-contrast", "info"],
  ]);
  assert.equal(r.insights[0].description, "Start rendering the page.");
  assert.equal(r.insights[0].displayValue, "1.2 s");
  assert.deepEqual(r.insights[0].resources, [
    { url: "https://ex.com/big.css", value: "900 ms" },
    { url: "https://ex.com/small.css", value: "200 ms" },
  ]);
  assert.equal(r.insights[1].description, "Drop dead rules.");
});

test("parsePageSpeed exposes agentic browsing only when the API has it", () => {
  const r = parsePageSpeed({ lighthouseResult: { categories: { agentic_browsing: { id: "agentic_browsing", title: "Agentic Browsing", auditRefs: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }] } }, audits: { a: { score: 1 }, b: { score: 1 }, c: { score: 1 }, d: { score: 1 } } } });
  assert.deepEqual(r.agentic, { passed: 4, total: 4 });
  assert.deepEqual(parsePageSpeed({ lighthouseResult: { categories: { performance: { score: 1 } } } }).agentic, null);
});

test("maskKey shows only the last 4 characters", () => {
  assert.equal(maskKey("AIzaSySuperSecret-abcd"), "****abcd");
  assert.equal(maskKey("abcde"), "****bcde");
});

test("cache expires after its hour and keys on url + strategy", () => {
  let now = 1_000;
  const c = makeCache<string>(3_600_000, () => now);
  const k = cacheKey("https://ex.com/", "mobile");
  assert.equal(c.get(k), null);
  c.set(k, "woo");
  assert.equal(c.get(k), "woo");
  assert.equal(c.get(cacheKey("https://ex.com/", "desktop")), null);
  now += 3_599_999;
  assert.equal(c.get(k), "woo");
  now += 1;
  assert.equal(c.get(k), null);
});

test("a request chain lists every file, the slowest chain first; an accessibility audit says what is wrong with the element", () => {
  const leaf = { url: "https://ex.com/b.js", navStartToEndTime: 900 };
  const chains = { r: { url: "https://ex.com/", navStartToEndTime: 300, children: { x: { url: "https://ex.com/x.css", navStartToEndTime: 400 }, a: { url: "https://ex.com/a.js", navStartToEndTime: 600, children: { b: leaf } } } } };
  const audit = (details: unknown) => parsePageSpeed({ lighthouseResult: { audits: { a: { title: "A", score: 0, details } } } }).insights[0].resources;
  const wanted = [{ url: "https://ex.com/", value: "300 ms" }, { url: "https://ex.com/a.js", value: "600 ms" }, { url: "https://ex.com/b.js", value: "900 ms" }, { url: "https://ex.com/x.css", value: "400 ms" }];
  assert.deepEqual(audit({ items: [{ type: "network-tree", chains }] }), wanted);
  assert.deepEqual(audit({ items: [{ type: "list-section", value: { type: "network-tree", chains } }] }), wanted);
  assert.deepEqual(audit({ items: [{ node: { selector: "p.x", explanation: "Fix any of the following:\n  Contrast of 3.9 (foreground #888)" } }] }), [{ url: "p.x", value: "Contrast of 3.9 (foreground #888)" }]);
});

test("each speed skill gets its own findings; a scan saved without categories has none to split", () => {
  const i = (id: string, category?: string, severity = "poor") => ({ id, title: id, description: "", score: 0, severity, displayValue: null, resources: [], category }) as unknown as PsInsight;
  const all = [i("color-contrast", "accessibility"), i("network-dependency-tree-insight", "performance"), i("note", "performance", "info")];
  assert.deepEqual(insightsFor("accessibility", all)?.map((x) => x.id), ["color-contrast"]);
  assert.deepEqual(insightsFor("performance", all)?.map((x) => x.id), ["network-dependency-tree-insight"]);
  assert.equal(insightsFor("pagespeed", all)?.length, 2);
  assert.equal(insightsFor("accessibility", [i("color-contrast")]), null);
  assert.equal(insightsFor("web-quality-audit", [i("color-contrast")])?.length, 1);
  assert.match(insightPrompt(all[0], "https://a.test/", "accessibility"), /^Follow [^\n]*skills\/accessibility\/SKILL\.md/);
});

test("a finding says whether fixing it can move a score", () => {
  const scan = (performance: number) =>
    parsePageSpeed({
      lighthouseResult: {
        categories: {
          performance: { score: performance, auditRefs: [{ id: "chain", weight: 0 }] },
          accessibility: { score: 0.96, auditRefs: [{ id: "contrast", weight: 7 }, { id: "label", weight: 0 }] },
        },
        audits: { chain: { title: "Chain", score: 0 }, contrast: { title: "Contrast", score: 0 }, label: { title: "Label", score: 0 } },
      },
    }).insights;
  const counts = (list: PsInsight[]) => Object.fromEntries(list.map((i) => [i.id, i.counts]));
  assert.deepEqual(counts(scan(0.99)), { chain: false, contrast: true, label: false });
  assert.deepEqual(counts(scan(0.7)), { chain: true, contrast: true, label: false });
  const [chain, contrast] = ["chain", "contrast"].map((id) => insightPrompt(scan(0.99).find((i) => i.id === id)!, null));
  assert.match(chain, /does not count toward the score/);
  assert.doesNotMatch(contrast, /does not count toward the score/);
  assert.match(contrast, /don't only describe it/);
});

test("a scan older than the live version is said to be old", () => {
  const at = "2026-12-23T13:32:21Z", done = "2026-12-23T13:33:43Z";
  assert.equal(scanNote({ state: "running", at }, Date.parse(done)), "building");
  assert.equal(scanNote({ state: "success", at, done }, Date.parse(at) + 1000), "stale");
  assert.equal(scanNote({ state: "success", at, done }, Date.parse(done) + 1000), null);
  assert.equal(scanNote({ state: "failed", at, done }, 1), null);
  assert.equal(scanNote({ state: "none" }, 1), null);
  assert.equal(scanNote(null, 1), null);
});

test("what an audit blames is found in nested tables, checklists and console rows", () => {
  const read = (details: unknown) => parsePageSpeed({ lighthouseResult: { audits: { a: { title: "A", score: 0, details } } } }).insights[0].resources;
  assert.deepEqual(read({ items: [{ type: "table", headings: [{ key: "ms", valueType: "ms" }], items: [{ source: { url: "/a.js" }, ms: 411.6 }] }] }), [{ url: "/a.js", value: "412 ms" }]);
  assert.deepEqual(read({ items: [{ type: "checklist", items: { a: { label: "no lazy", value: false }, b: { label: "ok", value: true } } }, { type: "node", selector: "img.hero" }] }).map((r) => r.url), ["no lazy", "img.hero"]);
  assert.deepEqual(read({ items: [{ line: "Crawl", message: "Syntax not understood" }] }), [{ url: "Crawl", value: "Syntax not understood" }]);
  assert.deepEqual(read({ items: [{ sourceLocation: { url: "/t.js" }, description: "no account" }] }), [{ url: "/t.js", value: "no account" }]);
});

test("findings go out a few at a time, per category; a metric only when nothing explains it", () => {
  const i = (id: string, category: string, more = {}) => ({ id, title: id, description: "", score: 0, severity: "bad", displayValue: null, resources: [], category, ...more }) as unknown as PsInsight;
  const a11y = Array.from({ length: 5 }, (_, n) => i(`a${n}`, "accessibility", { counts: n > 0 }));
  assert.deepEqual(batches([...a11y, i("s", "seo")]).map((g) => g.map((x) => x.id)), [["a1", "a2", "a3", "a4"], ["a0"], ["s"]]);
  const lcp = i("lcp", "performance", { metric: true });
  assert.deepEqual(insightsFor("pagespeed", [lcp, i("images", "performance")])?.map((x) => x.id), ["images"]);
  assert.deepEqual(insightsFor("pagespeed", [lcp])?.map((x) => x.id), ["lcp"]);
  const prompt = insightPrompt(a11y.slice(0, 2), "https://a.test/");
  assert.match(prompt, /^Follow skills\/pagespeed\/SKILL\.md and skills\/accessibility\/SKILL\.md\. Fix these 2 PageSpeed insights/);
  assert.match(prompt, /1\. a0[\s\S]*2\. a1/);
});
