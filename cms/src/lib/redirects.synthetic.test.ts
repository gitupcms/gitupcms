import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { checkRedirects, editRedirects, readRedirects, RedirectError } from "./redirects.ts";
import { mulberry32, syntheticInvalid, syntheticRedirects } from "./testing/synthetic.ts";

const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);

const CONFIGS = [
  `import { defineConfig } from "astro/config";\n\nexport default defineConfig({\n  site: "https://example.com",\n});\n`,
  `import { defineConfig } from 'astro/config';\n\nexport default defineConfig({\n  site: 'https://example.com',\n  redirects: {\n    '/gone': '/here',\n  },\n  trailingSlash: 'always',\n});\n`,
  `import { defineConfig } from "astro/config";\nexport default defineConfig({ output: "static", redirects: { "/x": { status: 302, destination: "/y" } } });\n`,
];

/** Parses the config as a script (imports and `export default` dropped): a syntax check that never runs it. */
const parses = (src: string) => new vm.Script(src.replace(/^import .*$/gm, "").replace("export default", ""));

const norm = (p: string) => p.replace(/(.)\/$/, "$1");

test("synthetic data is deterministic per seed", () => {
  assert.deepEqual(syntheticRedirects(7, 20), syntheticRedirects(7, 20));
  assert.deepEqual(syntheticInvalid(7), syntheticInvalid(7));
  assert.notDeepEqual(syntheticRedirects(7, 20), syntheticRedirects(8, 20));
  const a = mulberry32(1), b = mulberry32(1);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
});

test("valid synthetic redirects pass checkRedirects, with chains flattened", () => {
  for (const seed of SEEDS) {
    const list = syntheticRedirects(seed, 1 + (seed % 25));
    assert.equal(list.length, 1 + (seed % 25), `seed ${seed}`);
    const flat = checkRedirects(list);
    assert.deepEqual(flat.map((r) => r.from), list.map((r) => r.from), `seed ${seed}`);
    assert.deepEqual(flat.map((r) => r.status), list.map((r) => r.status), `seed ${seed}`);
    const sources = new Set(flat.map((r) => norm(r.from)));
    for (const r of flat) assert.ok(!sources.has(norm(r.to)), `seed ${seed}: ${r.from} -> ${r.to} is still a chain`);
    assert.deepEqual(checkRedirects(flat), flat, `seed ${seed}: checking twice changes nothing`);
  }
});

test("editRedirects writes a config readRedirects reads back, idempotently, and it parses", () => {
  for (const seed of SEEDS) {
    const base = CONFIGS[seed % CONFIGS.length];
    const flat = checkRedirects(syntheticRedirects(seed, seed % 20));
    const out = editRedirects(base, flat);
    assert.deepEqual(readRedirects(out), { editable: true, redirects: flat }, `seed ${seed}`);
    assert.equal(editRedirects(out, flat), out, `seed ${seed}: not idempotent`);
    assert.doesNotThrow(() => parses(out), `seed ${seed}: written config does not parse`);
    if (base.includes("site:")) assert.match(out, /site: ["']https:\/\/example\.com["']/);
  }
});

test("invalid synthetic redirects throw the matching RedirectError", () => {
  const kinds = new Set<string>();
  for (const seed of SEEDS) {
    const { kind, key, list } = syntheticInvalid(seed);
    kinds.add(kind);
    assert.throws(() => checkRedirects(list), (e: unknown) => e instanceof RedirectError && e.key === key, `seed ${seed}: ${kind}`);
  }
  assert.equal(kinds.size, 7, "every kind of invalid rule was generated");
});
