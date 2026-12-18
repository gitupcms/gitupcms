/** Which src/pages file Astro would render for a path. Pure, so it can be tested without a site. */

/** A site's translated URL sections, src/content/paths.json: `{ "tr": { "services": "hizmetler" } }` (key = English segment). */
export type SectionPaths = Record<string, Record<string, string>>;
export const SECTION_PATHS = "src/content/paths.json";

/** Only string maps of strings: the file is site content. */
export const sectionPaths = (value: unknown): SectionPaths =>
  Object.fromEntries(
    Object.entries(value && typeof value === "object" && !Array.isArray(value) ? value : {})
      .filter(([, m]) => m && typeof m === "object" && !Array.isArray(m))
      .map(([locale, m]) => [locale, Object.fromEntries(Object.entries(m as object).filter(([, v]) => typeof v === "string"))]),
  );

/**
 * A src/pages path with its translated section folders as their English segment: `[...locale]/[services]/[slug].astro`
 * → `[...locale]/services/[slug].astro`, the route Astro.routePattern keys and English URLs use. A folder param is
 * the English segment with `_` for `-` (`[international_patients]`).
 */
export const canonicalFile = (file: string, paths: SectionPaths = {}) => {
  const names = new Map(Object.values(paths).flatMap((m) => Object.keys(m)).map((k) => [k.replace(/-/g, "_"), k]));
  return file.replace(/\[(\w+)\]/g, (m, name: string) => names.get(name) ?? m);
};

/**
 * A URL with its translated section back in English: `/tr/hizmetler/x/` → `/tr/services/x/`.
 * shortcut: an unprefixed section is looked up in every language (the default language has no prefix), fine while
 * languages don't reuse each other's words for different sections; upgrade by passing the default locale.
 */
export const canonicalUrl = (path: string, paths: SectionPaths = {}) => {
  const back = (maps: Record<string, string>[], s: string) => {
    for (const m of maps) for (const [k, v] of Object.entries(m)) if (v === s) return k;
    return s;
  };
  const [, lead, first, second, tail] = /^(\/*)([^/?#]*)\/?([^/?#]*)(.*)$/s.exec(path) ?? [];
  if (first === undefined) return path;
  if (Object.hasOwn(paths, first)) return second ? `${lead}${first}/${back([paths[first]], second)}${tail}` : path;
  return `${lead}${back(Object.values(paths), first)}${path.slice(lead.length + first.length)}`;
};

const LOCALE_REST = /^\[\.\.\.(locale|lang)\]$/;
const LOCALE = /^[a-z]{2}(-[a-z]{2,4})?$/i;
const isRest = (s: string) => s.startsWith("[...");
const isDynamic = (s: string) => /^\[.+\]$/.test(s);

const matches = (route: string[], parts: string[]): boolean => {
  const [head, ...tail] = route;
  if (head === undefined) return !parts.length;
  // `[...locale]` is a prefix of at most one language code, not a catch-all.
  if (LOCALE_REST.test(head)) return matches(tail, parts) || (LOCALE.test(parts[0] ?? "") && matches(tail, parts.slice(1)));
  if (isRest(head)) return parts.some((_, i) => matches(tail, parts.slice(i + 1))) || matches(tail, parts);
  if (!parts.length || (head !== parts[0] && !isDynamic(head))) return false;
  return matches(tail, parts.slice(1));
};

/** `files` are src/pages paths. Most static segments wins, then the fewest rest parts, then the longer route. `paths`: the site's translated sections. */
export const matchRoute = (files: string[], path: string, paths: SectionPaths = {}): string | null => {
  const clean = canonicalUrl(path.split(/[?#]/)[0], paths).replace(/^\/+|\/+$/g, "");
  const parts = clean ? clean.split("/") : [];
  const found = files
    .map((file) => ({ file, route: canonicalFile(file, paths).slice("src/pages/".length).replace(/\.(astro|md|mdx)$/, "").replace(/(^|\/)index$/, "").split("/").filter(Boolean) }))
    .filter((c) => matches(c.route, parts));
  const rank = (r: string[]) => [r.filter((s) => !isDynamic(s)).length, -r.filter(isRest).length, r.length];
  found.sort((a, b) => {
    const [x, y] = [rank(a.route), rank(b.route)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
  });
  return found[0]?.file ?? null;
};

/**
 * The content entry a page URL shows, among `paths` (with their `contents`): `/tr/hizmetler/elektrik/` →
 * `src/content/services/tr/electrics.md`, by file name or its frontmatter `urlSlug`, in the URL's language folder.
 * Null unless exactly one fits.
 */
export const entryOf = (paths: string[], url: string, contents: Map<string, string | null | undefined>) => {
  const parts = url.split(/[?#]/)[0].split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  const last = parts.at(-1);
  if (!last) return null;
  const locale = parts.length > 1 && LOCALE.test(parts[0]) ? parts[0] : null;
  const found = paths.filter((p) => {
    const m = /^src\/content\/[^/]+\/(?:([^/]+)\/)?([^/]+)\.mdx?$/.exec(p);
    if (!m || (locale && m[1] && m[1] !== locale)) return false;
    return m[2] === last || /^---\r?\n[\s\S]*?^urlSlug:\s*["']?([^"'\r\n]+?)["']?\s*$/m.exec(contents.get(p) ?? "")?.[1] === last;
  });
  return found.length === 1 ? found[0] : null;
};
