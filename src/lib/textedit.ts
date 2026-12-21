/**
 * Finding rendered text in source files. The DOM shows decoded, whitespace-collapsed
 * text; the source may hold it HTML-escaped (.astro), JSON-escaped (.json) and wrapped
 * across lines, so each text gets a few flexible patterns.
 */

import { TextError } from "./i18n.ts";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const html = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const json = (s: string) => JSON.stringify(s).slice(1, -1);

type Variant = { name: "raw" | "html" | "json" | "yaml"; encode: (s: string) => string; region?: readonly [number, number] };
const VARIANTS: Variant[] = [
  { name: "raw", encode: (s) => s },
  { name: "html", encode: html },
  { name: "json", encode: json },
];
/** YAML single-quoted strings double their quotes: `'It''s here'` reads as `It's here`. */
const YAML: Variant = { name: "yaml", encode: (s) => s.replaceAll("'", "''") };

/** Words of `text` joined by any whitespace (or a <br>), so line wraps in the source still match. */
const pattern = (encoded: string) => new RegExp(encoded.trim().split(/\s+/).map(escapeRe).join("(?:\\s|<br\\s*\\/?>)+"), "g");
const wholePattern = (encoded: string) => new RegExp(`(?:["'>]|:[ \\t])[ \\t]*${pattern(encoded).source}[ \\t]*(?=["'<]|$)`, "gm");

const normalize = (text: string) => text.replace(/\s+/g, " ").trim();

/** Where a file's YAML is: a `.yml`/`.yaml` file whole, a Markdown/MDX frontmatter block only. */
const yamlRegion = (path: string, content: string): readonly [number, number] | undefined => {
  if (/\.ya?ml$/i.test(path)) return [0, content.length];
  if (!/\.mdx?$/i.test(path) || !content.startsWith("---")) return undefined;
  const end = content.indexOf("\n---", 3);
  return end < 0 ? undefined : [0, end];
};
/** The encodings to try, with YAML's quote doubling first where the file has YAML and the text has a quote to double. */
const variantsFor = (path: string, content: string, text: string): Variant[] => {
  const region = path && text.includes("'") ? yamlRegion(path, content) : undefined;
  return region ? [{ ...YAML, region }, ...VARIANTS] : VARIANTS;
};
const matchesOf = (content: string, re: RegExp, region?: readonly [number, number]) => {
  const all = [...content.matchAll(re)];
  return region ? all.filter((m) => m.index! >= region[0] && m.index! < region[1]) : all;
};

/** How often `text` appears in `content`, in whichever encoding matches most. */
export const countText = (content: string, text: string, path = "") => {
  const t = normalize(text);
  if (t.length < 2) return 0;
  return Math.max(...variantsFor(path, content, t).map((v) => matchesOf(content, pattern(v.encode(t)), v.region).length));
};

/** How often `text` is a whole value: a quoted string, an element's whole text or a YAML value (`title: Contact`). */
export const countWholeText = (content: string, text: string, path = "") => {
  const t = normalize(text);
  if (t.length < 2) return 0;
  return Math.max(...variantsFor(path, content, t).map((v) => matchesOf(content, wholePattern(v.encode(t)), v.region).length));
};

/**
 * Picks the Markdown body file from how many of the page's texts each candidate contains: a unique path with enough
 * matches (at least 2, or every text when fewer than 2 were sent), otherwise the tied top paths for the caller to resolve.
 */
export const pickBodySource = (counts: Map<string, number>, total: number): string | null | string[] => {
  if (!counts.size) return null;
  const top = Math.max(...counts.values());
  if (top < Math.min(2, total)) return null;
  const winners = [...counts].filter(([, count]) => count === top).map(([path]) => path).sort();
  return winners.length === 1 ? winners[0] : winners;
};

/**
 * Where a selected element's text likely comes from. Short texts ("Contact") occur in many files, so files that hold it
 * as a whole value (a JSON string, an element's text) come first, those of the page's language (/en/ -> en.json, en/) before others.
 */
export const textSources = (located: { path: string; count: number; whole: number }[], page: string) => {
  const locale = /^\/([a-z]{2}(?:-[a-z]{2,4})?)(?:\/|$)/i.exec(page)?.[1]?.toLowerCase();
  const ofLocale = (p: string) => Boolean(locale && new RegExp(`(^|/)${locale}(\\.|/)`, "i").test(p));
  const whole = located.filter((r) => r.whole > 0).sort((a, b) => Number(ofLocale(b.path)) - Number(ofLocale(a.path)) || a.count - b.count);
  return whole.length ? whole.slice(0, 3).map((r) => r.path) : located.slice(0, 2).map((r) => r.path);
};

const markupText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\{/g, "&#123;").replace(/\}/g, "&#125;");
const jsString = (q: string) => (s: string) => {
  const out = s.replace(/\\/g, "\\\\").replaceAll(q, `\\${q}`);
  return q === "`" ? out.replace(/\$\{/g, "\\${") : out;
};

/**
 * How a new text is written where the old one matched as is (no escapes to copy): a JSON string, a JS string,
 * an attribute or markup text. `br`: a line break in the text may become <br />.
 * shortcut: the quote is looked for on the match's own line only; a string spanning lines counts as markup.
 */
const rawContext = (path: string, content: string, at: number): { encode: (s: string) => string; br: boolean } => {
  if (/\.json$/i.test(path)) return { encode: json, br: false };
  if (!/\.(astro|html?|[jt]sx)$/i.test(path)) return { encode: (s) => s, br: /\.mdx?$/i.test(path) };
  const line = content.slice(content.lastIndexOf("\n", at - 1) + 1, at);
  let quote = "";
  let attr = false;
  for (let i = 0; i < line.length; i++) {
    if (quote) quote = line[i] === quote && line[i - 1] !== "\\" ? "" : quote;
    else if (`"'\``.includes(line[i])) (quote = line[i]), (attr = line[i] !== "`" && /[\w:-]=$/.test(line.slice(0, i))); // name="…", not `x = "…"`
  }
  const frontmatter = /\.astro$/i.test(path) && content.startsWith("---") && content.indexOf("\n---", 3) > at;
  if (quote && (frontmatter || (!attr && /\.[jt]sx$/i.test(path)))) return { encode: jsString(quote), br: false };
  if (quote) return { encode: (s) => s.replace(/&/g, "&amp;").replaceAll(quote, quote === '"' ? "&quot;" : "&#39;"), br: false };
  return { encode: markupText, br: true };
};

const inYaml = (path: string, content: string, at: number) =>
  /\.ya?ml$/i.test(path) || (/\.mdx?$/i.test(path) && content.startsWith("---") && content.indexOf("\n---", 3) > at);
/** A plain YAML value that would not read back as this string. */
const yamlUnsafe = /^[-?:,[\]{}#&*!|>'"%@`]|: |:$| #|^(?:true|false|null|yes|no|on|off|~|[-+]?\.?\d[\d.e_:+-]*)$/i;

/**
 * YAML (a .yml file, Markdown frontmatter): the new text is escaped for the value's quotes, and a plain value gets
 * quotes when it needs them. shortcut: like rawContext, only the match's own line is looked at.
 */
const replaceInYaml = (content: string, at: number, found: string, text: string) => {
  const start = content.lastIndexOf("\n", at - 1) + 1;
  const next = content.indexOf("\n", at + found.length);
  const [, lead, value, tail] = /^(\s*(?:- +)?(?:[^\s:#"'][^:#"'\n]*: +)?)([\s\S]*?)(\s*)$/.exec(content.slice(start, next < 0 ? content.length : next))!;
  const put = (s: string, encoded: string) => s.replace(found, () => encoded);
  const quote = at - start >= lead.length ? value[0] : "";
  let line = lead + put(value, quote === '"' ? json(text) : quote === "'" ? text.replaceAll("'", "''") : text) + tail;
  const plain = quote && quote !== '"' && quote !== "'" && /[:-] +$/.test(lead);
  if (plain && !yamlUnsafe.test(value) && yamlUnsafe.test(put(value, text))) line = lead + JSON.stringify(put(value, text)) + tail;
  return content.slice(0, start) + line + (next < 0 ? "" : content.slice(next));
};

/**
 * Replaces the single occurrence of `from` with `to`, encoded like the match (`path` tells how when it matched as is).
 * Returns null when `from` is missing or ambiguous in this file.
 */
export const replaceText = (content: string, from: string, to: string, path = ""): string | null => {
  const f = normalize(from);
  if (f.length < 2) return null;
  for (const v of variantsFor(path, content, f)) {
    const re = pattern(v.encode(f));
    const matches = matchesOf(content, re, v.region);
    if (!matches.length) continue;
    // The text also written as is elsewhere (the body) makes the YAML match ambiguous.
    if (matches.length !== 1 || (v.name === "yaml" && pattern(f).test(content))) return null;
    const lines = to.split("\n").map(normalize).filter(Boolean);
    if ((v.name === "raw" || v.name === "yaml") && inYaml(path, content, matches[0].index)) return replaceInYaml(content, matches[0].index, matches[0][0], lines.join(" "));
    const { encode, br } = v.name === "raw" ? rawContext(path, content, matches[0].index) : { encode: v.encode, br: v.name === "html" };
    return content.replace(re, () => (br ? lines.map(encode).join("<br />") : encode(lines.join(" "))));
  }
  return null;
};

/**
 * Applies an AI search/replace edit: exact first, then ignoring indentation and line wraps.
 * Throws when the search text is missing or not unique.
 */
export const applyEdit = (content: string, search: string, replace: string) => {
  const exact = content.split(search).length - 1;
  if (exact === 1) return content.replace(search, () => replace);
  if (exact > 1) throw new TextError("visual.err.matchesMany");
  const re = new RegExp(search.trim().split(/\s+/).map(escapeRe).join("\\s+"), "g");
  const loose = content.match(re)?.length ?? 0;
  if (loose !== 1) throw new TextError(loose ? "visual.err.matchesMany" : "visual.err.notFound");
  return content.replace(re, () => replace.trim());
};

/** The AI's answer applied to the target file: its new content and the edits that made it (for the proposal's diff). */
export const applyAnswer = (target: string, reply: string) => {
  let parsed: any;
  try {
    parsed = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
  } catch {
    throw new TextError("visual.err.badJsonShort");
  }
  let content = target;
  const edits: { search: string; replace: string }[] = [];
  for (const e of Array.isArray(parsed?.edits) ? parsed.edits : [])
    if (typeof e.search === "string" && e.search && typeof e.replace === "string") (content = applyEdit(content, e.search, e.replace)), edits.push({ search: e.search, replace: e.replace });
  return { content, edits };
};
