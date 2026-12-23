/**
 * Google PageSpeed Insights answer → the SEO panel's PageSpeed view: the four category scores, the audits worth
 * fixing (score below 1) with their affected resources, and a small in-memory cache (same url + strategy, 1 hour).
 */
import { followSkill, type SpeedSkill } from "./skills.ts";

export type PsSeverity = "bad" | "medium" | "info";
export type PsResource = { url: string; value: string | null };
export type PsInsight = {
  id: string;
  title: string;
  description: string;
  /** 0-99: on the Lighthouse scale times 100 (a score below 100 is worth seeing). */
  score: number;
  severity: PsSeverity;
  displayValue: string | null;
  resources: PsResource[];
  /** Lighthouse category; missing in scans saved before it was kept. */
  category?: "performance" | "accessibility" | "best-practices" | "seo";
  /** False when fixing it can't move a score: Lighthouse gives the audit no weight and its category is green. Missing in older scans. */
  counts?: boolean;
};
export type PsResult = {
  scores: { performance: number | null; accessibility: number | null; bestPractices: number | null; seo: number | null };
  /** Passing audits out of the category's audits, only when the API has an agentic-browsing category. */
  agentic: { passed: number; total: number } | null;
  insights: PsInsight[];
};

const pct = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) : null);
const severityOf = (score: number): PsSeverity => (score < 0.5 ? "bad" : score < 0.9 ? "medium" : "info");
const plain = (text: string) => text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/`([^`]+)`/g, "$1");

const formatValue = (n: number, type: string | undefined) =>
  type === "bytes" ? `${Math.round(n / 1024)} KB` : type === "ms" || type === "timespan" ? `${Math.round(n)} ms` : String(Math.round(n * 100) / 100);

/** Every file in the request chains of a "network dependency tree" audit, the slowest chain first, each before the files it loads: the audit passes only when none is left. */
const chainFiles = (chains: any, depth = 0): any[] => {
  if (!chains || typeof chains !== "object" || depth > 20) return [];
  const end = (c: any): number => Math.max(Number(c.navStartToEndTime) || 0, ...Object.values<any>(c.children ?? {}).map(end));
  return Object.values<any>(chains)
    .filter((c) => c?.url)
    .sort((a, b) => end(b) - end(a))
    .flatMap((c) => [c, ...chainFiles(c.children, depth + 1)]);
};

/** The resources an audit blames, biggest saving first, at most 5. */
const resourcesOf = (details: any): PsResource[] => {
  const items: any[] = Array.isArray(details?.items) ? details.items : [];
  const tree = items.map((it) => (it?.type === "network-tree" ? it : it?.value)).find((it) => it?.type === "network-tree");
  if (tree) return chainFiles(tree.chains).slice(0, 12).map((c) => ({ url: String(c.url), value: Number.isFinite(c.navStartToEndTime) ? formatValue(c.navStartToEndTime, "ms") : null }));
  const headings: any[] = Array.isArray(details?.headings) ? details.headings : [];
  const metrics = headings.filter((h) => h && typeof h.key === "string" && ["bytes", "ms", "numeric", "timespan"].includes(h.valueType));
  const rows: { url: string; n: number; value: string | null }[] = [];
  for (const it of items.slice(0, 300)) {
    if (!it || typeof it !== "object") continue;
    const url = String(it.url ?? it.node?.selector ?? it.node?.snippet ?? it.source?.url ?? it.selector ?? "").trim();
    if (!url) continue;
    let best = { n: -Infinity, value: null as string | null };
    for (const h of metrics) {
      const v = it[h.key];
      if (typeof v === "number" && Number.isFinite(v) && v > 0 && v > best.n) best = { n: v, value: formatValue(v, h.valueType) };
    }
    // Accessibility audits say what is wrong per element ("contrast of 3.9 (foreground #…)"); its first line only says "Fix any of the following".
    const why = String(it.node?.explanation ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
    rows.push({ url, n: best.n === -Infinity ? 0 : best.n, value: best.value ?? ((why[1] ?? why[0] ?? "").slice(0, 300) || null) });
  }
  return rows.sort((a, b) => b.n - a.n).slice(0, 5).map(({ url, value }) => ({ url, value }));
};

export const parsePageSpeed = (json: any): PsResult => {
  const lh = json?.lighthouseResult ?? {};
  const cats: Record<string, any> = lh.categories ?? {};
  const audits: Record<string, any> = lh.audits ?? {};
  const categoryScore = (id: string) => pct(cats[id]?.score);

  const agenticCat = Object.values(cats).find((c: any) => /agentic/i.test(String(c?.id ?? "")) || /agentic/i.test(String(c?.title ?? ""))) as any;
  let agentic: PsResult["agentic"] = null;
  if (agenticCat && Array.isArray(agenticCat.auditRefs) && agenticCat.auditRefs.length) {
    const refs: any[] = agenticCat.auditRefs;
    agentic = { passed: refs.filter((r) => audits[r?.id] && audits[r.id].score === 1).length, total: refs.length };
  }

  const categoryOf = (id: string) => (["accessibility", "best-practices", "seo", "performance"] as const).find((c) => (cats[c]?.auditRefs ?? []).some((r: any) => r?.id === id)) ?? "performance";
  // Speed insights have no weight of their own, but they are what slows the metrics down: they count while the speed score isn't green.
  const countsOf = (id: string, category: string) => {
    const weighs = Object.values(cats).some((c: any) => (c?.auditRefs ?? []).some((r: any) => r?.id === id && r.weight > 0));
    return weighs || (category === "performance" && (categoryScore("performance") ?? 0) < 90);
  };
  const insights: PsInsight[] = [];
  for (const [id, a] of Object.entries<any>(audits)) {
    if (!a || typeof a.score !== "number" || a.score >= 1) continue;
    if (a.scoreDisplayMode === "notApplicable" || a.scoreDisplayMode === "manual" || a.scoreDisplayMode === "informative") continue;
    const category = categoryOf(id);
    insights.push({
      id,
      title: String(a.title ?? id),
      description: plain(String(a.description ?? "")),
      score: Math.round(a.score * 100),
      severity: severityOf(a.score),
      displayValue: typeof a.displayValue === "string" && a.displayValue ? a.displayValue : null,
      resources: resourcesOf(a.details),
      category,
      counts: countsOf(id, category),
    });
  }
  insights.sort((a, b) => a.score - b.score || a.title.localeCompare(b.title));

  return {
    scores: { performance: categoryScore("performance"), accessibility: categoryScore("accessibility"), bestPractices: categoryScore("best-practices"), seo: categoryScore("seo") },
    agentic,
    insights,
  };
};

const VITALS = /lcp|largest-contentful|cls|layout-shift|inp-|interaction|blocking|input-delay|network-dependency/;
/** The insights a speed skill is about, the ones worth fixing (orange or red) only; null when the scan is too old to tell. */
export const insightsFor = (skill: SpeedSkill, insights: PsInsight[]): PsInsight[] | null => {
  const open = insights.filter((i) => i.severity !== "info");
  if (skill === "pagespeed" || skill === "web-quality-audit") return open;
  if (skill === "core-web-vitals") return open.filter((i) => VITALS.test(i.id));
  return open.some((i) => !i.category) ? null : open.filter((i) => i.category === skill);
};
/** What the AI Editor is asked for one insight. The skills come first: a long prompt is cut at its end. */
export const insightPrompt = (i: PsInsight, url: string | null, skill: SpeedSkill = "pagespeed", lang = "English") => {
  const own = i.category === "accessibility" || i.category === "best-practices" || i.category === "performance" ? i.category : null;
  const skills = [...new Set<SpeedSkill>(["pagespeed", ...(skill === "web-quality-audit" ? [] : [skill]), ...(own ? [own] : [])])];
  const res = i.resources.length ? ` Affected resources: ${i.resources.map((r) => `${r.url}${r.value ? ` (${r.value})` : ""}`).join(", ")}.` : "";
  const small = i.counts === false ? " This finding does not count toward the score: still fix it with the skill's recipe for it, in the source files, for every affected resource. Only when the skill has no recipe that fits, return no files and say in one sentence why it can stay." : " Edit the site's source files to fix this; don't only describe it.";
  return `${followSkill(...skills)} Fix this PageSpeed insight${url ? ` on ${url}` : " on the site"}: ${i.title}. ${i.description}${res}${small} Write the summary in ${lang}, short and plain.`;
};

/** What the site's latest Cloudflare build says about a scan: the new version isn't live yet, or it went live after the scan. */
export const scanNote = (build: { state?: string; at?: string; done?: string } | null, scannedAt?: number): "building" | "stale" | null => {
  if (build?.state === "running") return "building";
  const live = Date.parse(build?.done ?? build?.at ?? "");
  return build?.state === "success" && scannedAt && live > scannedAt ? "stale" : null;
};

export const HOUR = 3_600_000;
export const cacheKey = (url: string, strategy: string) => `${strategy} ${url}`;
export const makeCache = <T>(ttlMs: number, now: () => number = Date.now) => {
  const entries = new Map<string, { at: number; value: T }>();
  return {
    get: (key: string): T | null => {
      const e = entries.get(key);
      return e && now() - e.at < ttlMs ? e.value : null;
    },
    set: (key: string, value: T) => {
      entries.set(key, { at: now(), value });
    },
  };
};

/** What the panel shows for a saved key: its last 4 characters, never the key. */
export const maskKey = (key: string) => `****${key.slice(-4)}`;
