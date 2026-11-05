/**
 * Finding rendered text in source files. The DOM shows decoded, whitespace-collapsed
 * text; the source may hold it HTML-escaped (.astro), JSON-escaped (.json) and wrapped
 * across lines, so each text gets a few flexible patterns.
 */

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const html = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const json = (s: string) => JSON.stringify(s).slice(1, -1);

type Variant = { name: "raw" | "html" | "json"; encode: (s: string) => string };
const VARIANTS: Variant[] = [
  { name: "raw", encode: (s) => s },
  { name: "html", encode: html },
  { name: "json", encode: json },
];

/** Words of `text` joined by any whitespace, so line wraps in the source still match. */
const pattern = (encoded: string) => new RegExp(encoded.trim().split(/\s+/).map(escapeRe).join("\\s+"), "g");

const normalize = (text: string) => text.replace(/\s+/g, " ").trim();

/** How often `text` appears in `content`, in whichever encoding matches most. */
export const countText = (content: string, text: string) => {
  const t = normalize(text);
  if (t.length < 2) return 0;
  return Math.max(...VARIANTS.map((v) => content.match(pattern(v.encode(t)))?.length ?? 0));
};

/**
 * Replaces the single occurrence of `from` with `to`, encoded like the match.
 * Returns null when `from` is missing or ambiguous in this file.
 */
export const replaceText = (content: string, from: string, to: string): string | null => {
  const f = normalize(from);
  if (f.length < 2) return null;
  for (const v of VARIANTS) {
    const re = pattern(v.encode(f));
    const matches = content.match(re);
    if (!matches) continue;
    if (matches.length !== 1) return null;
    return content.replace(re, () => v.encode(to.replace(/\s+/g, " ").trim()));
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
  if (exact > 1) throw new Error("matches more than once");
  const re = new RegExp(search.trim().split(/\s+/).map(escapeRe).join("\\s+"), "g");
  const loose = content.match(re)?.length ?? 0;
  if (loose !== 1) throw new Error(loose ? "matches more than once" : "not found");
  return content.replace(re, () => replace.trim());
};
