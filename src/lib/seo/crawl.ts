/**
 * Runs the site check: reads the site's sitemap (else follows its links from the home page), fetches each page,
 * and checks them. It reads the live site, or the local `astro dev` copy of a site that isn't deployed.
 */
import { pageFacts, type PageFacts } from "./checks.ts";

export const MAX_PAGES = 60;
const MAX_LINKS = 150;

const get = async (url: string, method = "GET") => {
  try {
    const res = await fetch(url, { method, redirect: "follow", signal: AbortSignal.timeout(15_000), headers: { "User-Agent": "Gitupcms Marketing site check" } });
    return { status: res.status, text: method === "GET" && res.ok ? await res.text() : "", type: res.headers.get("content-type") ?? "" };
  } catch {
    return { status: 0, text: "", type: "" };
  }
};

/** Up to `limit` at once. */
const pool = async <T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>) => {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
};

const locs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));

/** Page URLs from the sitemap, moved onto `base` (a dev copy's sitemap names the live domain). */
const fromSitemap = async (base: string) => {
  for (const name of ["sitemap-index.xml", "sitemap.xml"]) {
    const index = await get(new URL(name, base).href);
    if (index.status !== 200 || !index.text.includes("<loc>")) continue;
    let urls = locs(index.text);
    if (index.text.includes("<sitemapindex")) urls = (await pool(urls.slice(0, 10), 4, async (u) => locs((await get(onBase(u, base))).text))).flat();
    return { found: true, urls: urls.map((u) => onBase(u, base)) };
  }
  return { found: false, urls: [] as string[] };
};
const onBase = (u: string, base: string) => {
  try {
    const url = new URL(u);
    return new URL(url.pathname + url.search, base).href;
  } catch {
    return u;
  }
};

/** `sitemap`: whether the site makes one, when `base` can't show it (`astro dev` serves no sitemap). */
export const crawl = async (base: string, sitemapKnown?: boolean) => {
  const root = base.endsWith("/") ? base : `${base}/`;
  const origin = new URL(root).origin;
  const sitemap = await fromSitemap(root);
  const queue = sitemap.urls.length ? [...new Set(sitemap.urls)].slice(0, MAX_PAGES) : [root];
  const seen = new Set(queue);
  const facts: PageFacts[] = [];
  // Without a sitemap, the pages the home page (and the next ones) link to.
  for (let i = 0; i < queue.length && facts.length < MAX_PAGES; i += 6) {
    const batch = queue.slice(i, i + 6);
    const got = await pool(batch, 6, async (url) => ({ url, res: await get(url) }));
    for (const { url, res } of got) {
      if (res.status && !res.type.includes("html") && res.status < 400) continue;
      const f = pageFacts(res.text, url, res.status || 599);
      facts.push(f);
      if (!sitemap.urls.length)
        for (const l of f.links) if (l.startsWith(origin) && !seen.has(l) && !/\.(png|jpe?g|webp|gif|svg|pdf|zip|xml|txt)$/i.test(l) && seen.size < MAX_PAGES) seen.add(l), queue.push(l);
    }
  }
  // Internal links to pages not checked above get one request each.
  const statuses = new Map(facts.map((f) => [f.url, f.status]));
  const unknown = [...new Set(facts.flatMap((f) => f.links))].filter((l) => l.startsWith(origin) && !statuses.has(l)).slice(0, MAX_LINKS);
  for (const [l, s] of await pool(unknown, 8, async (l) => [l, (await get(l, "HEAD")).status] as const)) statuses.set(l, s || 599);
  const [robots, llms] = await Promise.all([get(`${origin}/robots.txt`), get(`${origin}/llms.txt`)]);
  const files = { robots: robots.status === 200 && !robots.type.includes("html"), sitemap: sitemap.found || !!sitemapKnown, llms: llms.status === 200 && !llms.type.includes("html") };
  return { at: Date.now(), base: root, facts, links: Object.fromEntries([...statuses].filter(([, s]) => s >= 400)), files };
};
