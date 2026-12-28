/**
 * Gitupcms Marketing site check: what one rendered page says (title, description, headings, images, links, schema) and the
 * findings for it and for the whole site. Pure functions over HTML text (parse5, the HTML spec's parser), so the
 * test runs them without a browser.
 */
import { parse } from "parse5";

export type Severity = "critical" | "warning" | "suggestion";
export type Category = "indexing" | "meta" | "content" | "links" | "schema" | "social" | "keywords";
/** What the AI can write a fix for: a page field, an image's alt text, the site files, a redirect, a focus keyword. */
export type Fixable = "title" | "description" | "ogImage" | "schema" | "alt" | "robots" | "llms" | "sitemap" | "redirect" | "keyword";
export type Finding = { code: string; category: Category; severity: Severity; title: string; hint: string; url?: string; current?: string; fix?: Fixable };

export type PageFacts = {
  url: string;
  status: number;
  title: string;
  description: string;
  canonical: string;
  robots: string;
  lang: string;
  viewport: boolean;
  h1: string[];
  ogTitle: string;
  ogImage: string;
  jsonLd: { ok: boolean; types: string[] }[];
  images: { src: string; alt: string | null }[];
  links: string[];
  words: number;
  /** The start of the main text, for the AI to write from. */
  excerpt: string;
  /** Changed in the repo by Gitupcms Marketing since the check, so the live site shows it after its next deploy. */
  pending?: string[];
};

type Node = { nodeName: string; tagName?: string; attrs?: { name: string; value: string }[]; childNodes?: Node[]; value?: string; content?: Node };
const SKIP = new Set(["script", "style", "noscript", "template", "svg"]);
const attr = (n: Node, name: string) => n.attrs?.find((a) => a.name === name)?.value ?? null;
const all = (n: Node, tag: string, out: Node[] = []) => {
  for (const c of n.childNodes ?? []) {
    if (c.tagName === tag) out.push(c);
    all(c, tag, out);
  }
  return out;
};
const first = (n: Node, tag: string) => all(n, tag)[0];
const textOf = (n: Node): string => (n.nodeName === "#text" ? (n.value ?? "") : SKIP.has(n.tagName ?? "") ? " " : (n.childNodes ?? []).map(textOf).join(n.tagName && /^(p|div|li|h\d|br|td|section|article)$/.test(n.tagName) ? " " : ""));
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const meta = (head: Node, key: string, value: string) => (attr(all(head, "meta").find((m) => attr(m, key)?.toLowerCase() === value) ?? ({} as Node), "content") ?? "").trim();

/** Facts of one rendered page. `url` is where it was fetched (links resolve against it). */
export const pageFacts = (html: string, url: string, status = 200): PageFacts => {
  const doc = parse(html) as unknown as Node;
  const root = first(doc, "html") ?? doc;
  const head = first(root, "head") ?? root;
  const body = first(root, "body") ?? root;
  const main = first(body, "main") ?? body;
  const abs = (href: string) => {
    try {
      return new URL(href, url).href.replace(/#.*$/, "");
    } catch {
      return "";
    }
  };
  const mainText = squash(textOf(main));
  const canonical = all(head, "link").find((l) => attr(l, "rel")?.toLowerCase().split(/\s+/).includes("canonical"));
  return {
    url,
    status,
    title: squash(textOf(first(head, "title") ?? ({ nodeName: "#text", value: "" } as Node))),
    description: meta(head, "name", "description"),
    canonical: canonical ? abs(attr(canonical, "href") ?? "") : "",
    robots: meta(head, "name", "robots").toLowerCase(),
    lang: attr(root, "lang") ?? "",
    viewport: !!meta(head, "name", "viewport"),
    h1: all(body, "h1").map((h) => squash(textOf(h))),
    ogTitle: meta(head, "property", "og:title"),
    ogImage: meta(head, "property", "og:image"),
    jsonLd: all(root, "script")
      .filter((x) => attr(x, "type")?.toLowerCase() === "application/ld+json")
      .map((x) => {
        try {
          const v = JSON.parse((x.childNodes ?? []).map((c) => c.value ?? "").join(""));
          const nodes = [v, ...(Array.isArray(v) ? v : []), ...(Array.isArray(v?.["@graph"]) ? v["@graph"] : [])];
          return { ok: true, types: nodes.flatMap((n) => n?.["@type"] ?? []).flat().map(String) };
        } catch {
          return { ok: false, types: [] };
        }
      }),
    images: all(body, "img").map((i) => ({ src: abs(attr(i, "src") ?? ""), alt: attr(i, "alt") })),
    links: [...new Set(all(body, "a").map((a) => attr(a, "href") ?? "").filter((h) => h && !/^(mailto|tel|javascript):/i.test(h) && !h.startsWith("#")).map(abs).filter(Boolean))],
    words: mainText.split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w)).length,
    excerpt: mainText.slice(0, 800),
  };
};

export const TITLE = { min: 30, max: 60 };
export const DESCRIPTION = { min: 70, max: 160 };

/** Findings of one page. */
export const pageFindings = (p: PageFacts, keyword = ""): Finding[] => {
  const f: Finding[] = [];
  const add = (x: Omit<Finding, "url">) => f.push({ ...x, url: p.url });
  if (p.status >= 400) return [{ code: "page-error", category: "indexing", severity: "critical", title: `The page answers ${p.status}`, hint: "Search engines drop pages that don't load.", url: p.url }];
  if (/noindex/.test(p.robots)) add({ code: "noindex", category: "indexing", severity: "warning", title: "Hidden from search (noindex)", hint: "Fine for thank-you or legal pages; otherwise this page can't be found on Google.", current: p.robots });
  if (!p.title) add({ code: "title-missing", category: "meta", severity: "critical", title: "No title", hint: "The title is the blue link in search results.", fix: "title" });
  else if (p.title.length > TITLE.max) add({ code: "title-long", category: "meta", severity: "warning", title: "Title too long", hint: `Google cuts titles after about ${TITLE.max} characters.`, current: p.title, fix: "title" });
  else if (p.title.length < TITLE.min) add({ code: "title-short", category: "meta", severity: "suggestion", title: "Title is short", hint: `${TITLE.min}–${TITLE.max} characters say more about the page.`, current: p.title, fix: "title" });
  if (!p.description) add({ code: "description-missing", category: "meta", severity: "warning", title: "No meta description", hint: "Without one Google picks a snippet from the page.", fix: "description" });
  else if (p.description.length > DESCRIPTION.max) add({ code: "description-long", category: "meta", severity: "suggestion", title: "Description too long", hint: `Google cuts descriptions after about ${DESCRIPTION.max} characters.`, current: p.description, fix: "description" });
  else if (p.description.length < DESCRIPTION.min) add({ code: "description-short", category: "meta", severity: "suggestion", title: "Description is short", hint: `${DESCRIPTION.min}–${DESCRIPTION.max} characters fill the snippet.`, current: p.description, fix: "description" });
  if (!p.canonical) add({ code: "canonical-missing", category: "indexing", severity: "suggestion", title: "No canonical link", hint: "A canonical tells Google which address is the real one." });
  else if (new URL(p.canonical).pathname !== new URL(p.url).pathname) add({ code: "canonical-other", category: "indexing", severity: "warning", title: "Canonical points to another page", hint: "Google may index that page instead of this one.", current: p.canonical });
  if (!p.lang) add({ code: "lang-missing", category: "indexing", severity: "suggestion", title: "No language on <html>", hint: "lang tells search engines and screen readers the page's language." });
  if (!p.viewport) add({ code: "viewport-missing", category: "indexing", severity: "warning", title: "No viewport meta tag", hint: "Without it the page isn't mobile-friendly." });
  if (!p.h1.length) add({ code: "h1-missing", category: "content", severity: "warning", title: "No H1 heading", hint: "One main heading says what the page is about." });
  else if (p.h1.length > 1) add({ code: "h1-many", category: "content", severity: "suggestion", title: "More than one H1 heading", hint: "Keep one H1; use H2 for sections.", current: p.h1.join(" · ") });
  const noAlt = p.images.filter((i) => i.alt === null);
  if (noAlt.length) add({ code: "img-alt", category: "content", severity: "suggestion", title: "Images without alt text", hint: "Alt text describes images to Google Images and screen readers.", fix: "alt", current: `${noAlt.length}: ${noAlt.map((i) => i.src.split("/").pop()).join(", ")}` });
  if (p.words < 300) add({ code: "thin", category: "content", severity: "suggestion", title: "Thin content", hint: "Pages under ~300 words rarely rank, unless they are meant to be short.", current: `${p.words} words` });
  if (!p.ogImage) add({ code: "og-image", category: "social", severity: "suggestion", title: "No share image", hint: "Links shared on social media show no picture.", fix: "ogImage" });
  if (p.jsonLd.some((j) => !j.ok)) add({ code: "schema-invalid", category: "schema", severity: "warning", title: "Broken structured data", hint: "A JSON-LD block doesn't parse, so Google ignores it.", fix: "schema" });
  else if (!p.jsonLd.length) add({ code: "schema-missing", category: "schema", severity: "suggestion", title: "No structured data", hint: "Schema (JSON-LD) can earn rich results.", fix: "schema" });
  // A focus keyword (set per page) should be where search engines and readers look first.
  const k = keyword.trim().toLowerCase();
  if (k) {
    const missing = [["title", p.title], ["description", p.description], ["H1", p.h1.join(" ")], ["opening text", p.excerpt.slice(0, 300)]].filter(([, v]) => !v.toLowerCase().includes(k)).map(([n]) => n);
    if (missing.length) add({ code: "keyword-missing", category: "keywords", severity: "suggestion", title: "Focus keyword not used", hint: `“${keyword}” isn't in the ${missing.join(", ")}.`, current: keyword, fix: missing.includes("title") ? "title" : missing.includes("description") ? "description" : undefined });
  } else if (p.status < 400) add({ code: "keyword-none", category: "keywords", severity: "suggestion", title: "No focus keyword", hint: "The search phrase this page should rank for; the check then sees whether the page uses it.", fix: "keyword" });
  return f;
};

/** Findings across pages: duplicates, broken internal links, and the site files. */
export const siteFindings = (pages: PageFacts[], linkStatus: Map<string, number>, files: { robots: boolean; sitemap: boolean; llms: boolean }): Finding[] => {
  const f: Finding[] = [];
  const ok = pages.filter((p) => p.status < 400);
  for (const [key, label, fix] of [["title", "title", "title"], ["description", "description", "description"]] as const) {
    const by = new Map<string, PageFacts[]>();
    for (const p of ok) if (p[key]) by.set(p[key], [...(by.get(p[key]) ?? []), p]);
    for (const [value, same] of by)
      if (same.length > 1) for (const p of same) f.push({ code: `${key}-duplicate`, category: "meta", severity: "warning", title: `Same ${label} as another page`, hint: `Each page needs its own ${label}; ${same.length} pages share this one.`, url: p.url, current: value, fix });
  }
  for (const p of ok)
    for (const l of p.links) {
      const s = linkStatus.get(l);
      if (s && s >= 400) f.push({ code: "link-broken", category: "links", severity: "warning", title: "Broken link", hint: `Links to a page that answers ${s}. A redirect sends visitors (and Google) to the right page.`, url: p.url, current: l, fix: "redirect" });
    }
  if (!files.robots) f.push({ code: "robots-missing", category: "indexing", severity: "suggestion", title: "No robots.txt", hint: "robots.txt says what crawlers may read and where the sitemap is.", fix: "robots" });
  if (!files.sitemap) f.push({ code: "sitemap-missing", category: "indexing", severity: "warning", title: "No sitemap", hint: "A sitemap lists every page for search engines. Gitupcms Marketing can add one without a new package.", fix: "sitemap" });
  if (!files.llms) f.push({ code: "llms-missing", category: "indexing", severity: "suggestion", title: "No llms.txt", hint: "A short Markdown summary of the site for AI assistants.", fix: "llms" });
  return f;
};

/** 0–100: the share of checks that passed, weighted by severity. */
export const score = (pages: number, findings: Finding[]) => {
  const weight = { critical: 10, warning: 4, suggestion: 1 };
  // No focus keyword is a nudge, not a fault.
  const lost = findings.reduce((n, x) => n + (x.code === "keyword-none" ? 0 : weight[x.severity]), 0);
  const budget = Math.max(1, pages) * 30 + 20;
  return Math.max(0, Math.round(100 - (lost / budget) * 100));
};
/** The site check's inputs, kept so a fix can update the findings before the next check. */
export type Inputs = { facts: PageFacts[]; links: Record<string, number>; files: { robots: boolean; sitemap: boolean; llms: boolean }; keywords: Record<string, string> };
export const findingsOf = ({ facts, links, files, keywords }: Inputs) => {
  const findings = [...facts.flatMap((p) => pageFindings(p, keywords[p.url] ?? "")), ...siteFindings(facts, new Map(Object.entries(links)), files)];
  return { findings, score: score(facts.length, findings) };
};
export const grade = (n: number) => (n >= 90 ? "A" : n >= 80 ? "B" : n >= 65 ? "C" : n >= 50 ? "D" : "F");
