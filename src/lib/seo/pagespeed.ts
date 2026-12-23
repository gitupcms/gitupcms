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
  /** A measured time (LCP, blocking time) and not a cause: the other findings are what to fix. */
  metric?: boolean;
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

/** An audit's rows with their numeric columns: newer insights nest tables, single elements and checklists in a list. */
const rowsOf = (details: any): { it: any; headings: any[] }[] => {
  const headings = (Array.isArray(details?.headings) ? details.headings : []).filter((h: any) => h && typeof h.key === "string" && ["bytes", "ms", "numeric", "timespan"].includes(h.valueType));
  return (Array.isArray(details?.items) ? details.items : []).flatMap((it: any) => {
    if (!it || typeof it !== "object") return [];
    if (it.type === "table" || it.type === "list") return rowsOf(it);
    if (it.type === "list-section") return rowsOf({ items: [it.value] });
    if (it.type === "checklist") return Object.values<any>(it.items ?? {}).filter((x) => x?.value === false).map((x) => ({ it: { label: x.label }, headings: [] }));
    return [{ it, headings }];
  });
};

/** The resources an audit blames, biggest saving first, at most 8. */
const resourcesOf = (details: any): PsResource[] => {
  const items: any[] = Array.isArray(details?.items) ? details.items : [];
  const tree = items.map((it) => (it?.type === "network-tree" ? it : it?.value)).find((it) => it?.type === "network-tree");
  if (tree) return chainFiles(tree.chains).slice(0, 12).map((c) => ({ url: String(c.url), value: Number.isFinite(c.navStartToEndTime) ? formatValue(c.navStartToEndTime, "ms") : null }));
  const rows: { url: string; n: number; value: string | null }[] = [];
  for (const { it, headings } of rowsOf(details).slice(0, 300)) {
    const node = it.node ?? (it.type === "node" ? it : null);
    const url = String(it.url ?? node?.selector ?? node?.snippet ?? it.source?.url ?? it.sourceLocation?.url ?? it.selector ?? it.text ?? it.line ?? it.issueType ?? it.groupLabel ?? it.label ?? "").trim();
    if (!url) continue;
    let best = { n: -Infinity, value: null as string | null };
    for (const h of headings) {
      const v = it[h.key];
      if (typeof v === "number" && Number.isFinite(v) && v > 0 && v > best.n) best = { n: v, value: formatValue(v, h.valueType) };
    }
    // Accessibility audits say what is wrong per element ("contrast of 3.9 (foreground #…)"); its first line only says "Fix any of the following".
    const why = String(node?.explanation ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
    // Others say it beside the row: a console message, a robots.txt error, the reasons for an image, what moved a section.
    const said = [it.href, it.description, it.message, ...(it.subItems?.items ?? []).map((x: any) => x?.reason ?? x?.cause ?? x?.url)].filter((x) => typeof x === "string");
    const text = [why[1] ?? why[0], ...said].filter(Boolean).join("; ").slice(0, 300);
    rows.push({ url, n: best.n === -Infinity ? 0 : best.n, value: [best.value, text].filter(Boolean).join(", ") || null });
  }
  return rows.sort((a, b) => b.n - a.n).slice(0, 8).map(({ url, value }) => ({ url, value }));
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
  const metrics = new Set((cats.performance?.auditRefs ?? []).filter((r: any) => r?.group === "metrics" || r?.group === "hidden").map((r: any) => r.id));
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
      ...(metrics.has(id) ? { metric: true } : {}),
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
  const worth = insights.filter((i) => i.severity !== "info");
  // A slow metric stands alone only when nothing says why.
  const open = worth.some((i) => i.category === "performance" && !i.metric) ? worth.filter((i) => !i.metric) : worth;
  if (skill === "pagespeed" || skill === "web-quality-audit") return open;
  if (skill === "core-web-vitals") return open.filter((i) => VITALS.test(i.id));
  return open.some((i) => !i.category) ? null : open.filter((i) => i.category === skill);
};
/** Findings one request can take together: of one category, so they need the same skills and often the same files; what moves a score first. */
export const batches = (insights: PsInsight[], size = 4): PsInsight[][] => {
  const groups = new Map<string, PsInsight[]>();
  for (const i of [...insights].sort((a, b) => Number(b.counts !== false) - Number(a.counts !== false))) groups.set(i.category ?? "", [...(groups.get(i.category ?? "") ?? []), i]);
  return [...groups.values()].flatMap((g) => Array.from({ length: Math.ceil(g.length / size) }, (_, n) => g.slice(n * size, (n + 1) * size)));
};

/** What the AI Editor is asked for one insight, or a few of one category. The skills come first: a long prompt is cut at its end. */
export const insightPrompt = (insight: PsInsight | PsInsight[], url: string | null, skill: SpeedSkill = "pagespeed", lang = "English") => {
  const list = [insight].flat();
  const own = list.flatMap((i) => (i.category && i.category !== "seo" ? [i.category] : []));
  const skills = [...new Set<SpeedSkill>(["pagespeed", ...(skill === "web-quality-audit" ? [] : [skill]), ...own])];
  const about = (i: PsInsight) => {
    const res = i.resources.length ? ` Affected resources: ${i.resources.map((r) => `${r.url}${r.value ? ` (${r.value})` : ""}`).join(", ")}.` : "";
    const small = i.counts === false ? " This finding does not count toward the score: still fix it with the skill's recipe for it, in the source files, for every affected resource. Only when the skill has no recipe that fits, leave it and say in one sentence why it can stay." : " Edit the site's source files to fix this; don't only describe it.";
    return `${i.title}${i.displayValue ? ` (${i.displayValue})` : ""}. ${i.description}${res}${small}`;
  };
  const on = url ? ` on ${url}` : " on the site";
  const what = list.length === 1 ? `Fix this PageSpeed insight${on}: ${about(list[0])}` : `Fix these ${list.length} PageSpeed insights${on}, all of them in this one answer:\n${list.map((i, n) => `${n + 1}. ${about(i)}`).join("\n")}\nAsk for every file you need before you answer.`;
  return `${followSkill(...skills)} ${what} Write the summary in ${lang}, short and plain${list.length > 1 ? ", with what was done for each" : ""}.`;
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
