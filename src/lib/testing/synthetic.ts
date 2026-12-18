/** Seeded, deterministic test data: the same seed always gives the same data, so a failing seed can be replayed. */
import { STATUSES, type Redirect } from "../redirects.ts";

/** mulberry32: a tiny 32-bit PRNG, returns floats in [0, 1). */
export const mulberry32 = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const WORDS = ["blog", "news", "docs", "about", "team", "products", "pricing", "guides", "contact", "careers", "old", "legacy", "2023", "shop", "help", "faq", "press", "events", "en", "tr", "category", "tags", "archive", "v1", "start"];
const PARAMS = ["[slug]", "[id]", "[...path]"];

const norm = (p: string) => p.replace(/(.)\/$/, "$1");

/**
 * `n` valid redirects: unique sources (also with a trailing slash ignored), statuses Astro accepts, some `[slug]`-style
 * patterns, external destinations, and chains (a rule pointing at an earlier rule's source), never a loop.
 */
export const syntheticRedirects = (seed: number, n: number): Redirect[] => {
  const rnd = mulberry32(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
  const path = () => `/${Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => pick(WORDS)).join("/")}${rnd() < 0.1 ? ".html" : ""}`;
  const sources = new Set<string>();
  const dests = new Set<string>();
  const out: (Redirect & { param?: string })[] = [];
  for (let tries = 0; out.length < n && tries < n * 50; tries++) {
    const param = rnd() < 0.25 ? pick(PARAMS) : undefined;
    let from = param ? `${path()}/${param}` : path();
    if (sources.has(norm(from)) || dests.has(norm(from))) continue;
    if (rnd() < 0.15 && from !== "/") from += "/";
    const status = rnd() < 0.5 ? 301 : pick(STATUSES);
    // A chain only to an earlier source (so no loop) with the same parameter (so no missing one).
    const earlier = out.filter((r) => r.param === param);
    let to: string;
    if (earlier.length && rnd() < 0.3) to = pick(earlier).from;
    else if (!param && rnd() < 0.15) to = `https://example.com${path()}${rnd() < 0.5 ? "?ref=old" : ""}`;
    else if (!param && rnd() < 0.1) to = "/";
    else {
      to = param ? `${path()}/${param}` : path();
      if (sources.has(norm(to)) || norm(to) === norm(from)) continue;
    }
    sources.add(norm(from));
    if (to.startsWith("/")) dests.add(norm(to));
    out.push({ from, to, status, param });
  }
  return out.map(({ from, to, status }) => ({ from, to, status }));
};

export type InvalidCase = { kind: string; key: string; list: Redirect[] };

/** One invalid redirect list (mixed into valid rules) and the RedirectError key checkRedirects must throw for it. */
export const syntheticInvalid = (seed: number): InvalidCase => {
  const rnd = mulberry32(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
  const word = () => `${pick(WORDS)}-${Math.floor(rnd() * 1000)}`;
  // The invalid rules live under /zz-…, which syntheticRedirects never makes, so the valid noise cannot touch them.
  const a = `/zz-${word()}`, b = `/zz-${word()}-b`, c = `/zz-${word()}-c`;
  const cases: (() => Omit<InvalidCase, "list"> & { bad: Redirect[] })[] = [
    () => ({ kind: "no-slash", key: "redirects.err.source", bad: [{ from: pick([a.slice(1), `https://x.com${a}`, `./${word()}`, "", "#top"]), to: b, status: 301 }] }),
    () => ({ kind: "bad-destination", key: "redirects.err.destination", bad: [{ from: a, to: pick([b.slice(1), "ftp://x.com/a", "mailto:a@b.c", `${b} x`]), status: 301 }] }),
    () => ({ kind: "duplicate", key: "redirects.err.twice", bad: [{ from: a, to: b, status: 301 }, { from: rnd() < 0.5 ? a : `${a}/`, to: c, status: 302 }] }),
    () => ({ kind: "self", key: "redirects.err.self", bad: [{ from: a, to: pick([a, `${a}/`]), status: pick(STATUSES) }] }),
    () => ({ kind: "loop", key: "redirects.err.loop", bad: rnd() < 0.5 ? [{ from: a, to: b, status: 301 }, { from: b, to: a, status: 301 }] : [{ from: a, to: b, status: 301 }, { from: b, to: c, status: 302 }, { from: c, to: `${a}/`, status: 301 }] }),
    () => ({ kind: "bad-status", key: "redirects.err.status", bad: [{ from: a, to: b, status: pick([200, 300, 304, 404, 410, 500, 309]) }] }),
    () => ({ kind: "missing-param", key: "redirects.err.params", bad: [{ from: a, to: `${b}/[slug]`, status: 301 }] }),
  ];
  const { kind, key, bad } = pick(cases)();
  const noise = syntheticRedirects(seed, Math.floor(rnd() * 6));
  const at = Math.floor(rnd() * (noise.length + 1));
  return { kind, key, list: [...noise.slice(0, at), ...bad, ...noise.slice(at)] };
};
