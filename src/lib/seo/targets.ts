/**
 * Where a page's SEO fields live in the repo, and the edit that changes one. A static page (one language folder at
 * most) keeps them in page settings (src/content/page-settings.json, by route and language); a page made from a
 * content entry (/blog/[slug]) keeps them in that entry's frontmatter.
 */
import type { Collection } from "../detect";
import { routePattern } from "../pagesettings.ts";
import { canonicalUrl, type SectionPaths } from "../route.ts";
import { parse, stringify } from "../serialization.ts";

export type Field = "title" | "description" | "ogImage" | "schema";
export type Target =
  | { kind: "settings"; route: string; locale: string | null }
  | { kind: "entry"; path: string; collection: string; key: string };

const PAGE = /^src\/pages\/(?!.*\/_)(.+)\.(astro|md|mdx)$/;
const LOCALE = /^\[\.\.\.(locale|lang)\]$/;

/** The route of `pathname` among the site's page files: the most specific match first (fewer parameters). `paths`: translated sections. */
export const matchRoute = (files: string[], pathname: string, paths: SectionPaths = {}) => {
  const want = canonicalUrl(pathname, paths).replace(/\/+$/, "").replace(/^\//, "");
  const routes = files
    .filter((f) => PAGE.test(f))
    .map((file) => {
      const segs = routePattern(file, paths).split("/").filter(Boolean);
      return { file, segs, params: segs.filter((s) => s.startsWith("[")).length };
    })
    .sort((a, b) => a.params - b.params);
  for (const r of routes) {
    const parts = want ? want.split("/") : [];
    const values: Record<string, string> = {};
    const match = (i: number, j: number): boolean => {
      if (i === r.segs.length) return j === parts.length;
      const s = r.segs[i];
      const rest = /^\[\.\.\.(\w+)\]$/.exec(s);
      // A rest parameter takes zero or more segments.
      if (rest) {
        for (let k = j; k <= parts.length; k++) if (match(i + 1, k)) return (values[rest[1]] = parts.slice(j, k).join("/")), true;
        return false;
      }
      const one = /^\[(\w+)\]$/.exec(s);
      if (j >= parts.length) return false;
      if (one) return match(i + 1, j + 1) && ((values[one[1]] = parts[j]), true);
      return s === parts[j] && match(i + 1, j + 1);
    };
    if (match(0, 0)) return { file: r.file, route: `/${r.segs.join("/")}`, values, dynamic: r.segs.some((s) => s.startsWith("[") && !LOCALE.test(s)) };
  }
  return null;
};

/** The route path of a page URL on a site served under astro.config's `base` (e.g. /docs). */
export const routePath = (url: string, base = "/") => {
  const path = new URL(url, "http://x").pathname;
  const b = `/${base.replace(/^\/+|\/+$/g, "")}`;
  return b !== "/" && (path === b || path.startsWith(`${b}/`)) ? path.slice(b.length) || "/" : path;
};
/** astro.config's `base`, when it's a plain string. */
export const astroBase = (src: string) => /\bbase\s*:\s*["'`]([^"'`]+)["'`]/.exec(src)?.[1] ?? "/";

/** Description-like frontmatter field of a collection, if it has one. */
export const descriptionKey = (c: Collection) => c.fields.find((f) => /^(description|excerpt|summary|seoDescription)$/i.test(f.name))?.name ?? null;

/**
 * Where `field` of the page at `pathname` is written. `entries` are content files (path → collection) the
 * dynamic route may render; the one named like the last URL segment is the page's entry.
 */
export const findTarget = (files: string[], collections: Collection[], pathname: string, field: Field, i18n: { defaultLocale: string; locales: string[] } | null, paths: SectionPaths = {}): Target | { error: string } => {
  const m = matchRoute(files, pathname, paths);
  if (!m) return { error: `No page file serves ${pathname}.` };
  if (!m.dynamic) {
    const lang = m.values.locale ?? m.values.lang ?? "";
    const locale = lang && i18n && lang !== i18n.defaultLocale && i18n.locales.includes(lang) ? lang : null;
    return { kind: "settings", route: m.route, locale };
  }
  if (field === "ogImage") return { error: "Share images of content entries are set in the entry (its image field)." };
  if (field === "schema") return { error: "Structured data of content entries comes from their page template; add it there (AI Editor)." };
  const slug = pathname.replace(/\/+$/, "").split("/").pop() ?? "";
  for (const c of collections) {
    const path = files.find((f) => f.startsWith(`${c.path}/`) && f.slice(c.path.length + 1).replace(/\.[^.]+$/, "").replace(/\/index$/, "").split("/").pop() === slug);
    if (!path) continue;
    const key = field === "title" ? (c.fields.find((f) => f.name === "title")?.name ?? c.primary) : descriptionKey(c);
    if (!key) return { error: `${c.label} has no description field to write.` };
    return { kind: "entry", path, collection: c.name, key };
  }
  return { error: `No content entry named “${slug}” was found for ${pathname}.` };
};

const get = (o: any, path: string[]) => path.reduce((v, k) => (v && typeof v === "object" ? v[k] : undefined), o);
const set = (o: any, path: string[], value: string | null) => {
  let cur = o;
  for (const k of path.slice(0, -1)) cur = cur[k] && typeof cur[k] === "object" ? cur[k] : (cur[k] = {});
  if (value === null || value === "") delete cur[path.at(-1)!];
  else cur[path.at(-1)!] = value;
};
const settingsPath = (t: Extract<Target, { kind: "settings" }>, field: Field) => {
  // Images and schema are shared by all languages.
  const own = field === "ogImage" ? ["og", "image"] : field === "schema" ? ["schema"] : ["seo", field];
  return t.locale && field !== "ogImage" && field !== "schema" ? [t.route, "translations", t.locale, ...own] : [t.route, ...own];
};

/** The field's current value in the file's text. */
export const readField = (t: Target, field: Field, text: string, format: Collection["format"] = "yaml-frontmatter"): string => {
  if (t.kind === "settings") return String(get(text.trim() ? JSON.parse(text) : {}, settingsPath(t, field)) ?? "");
  return String(parse(text, format)[t.key] ?? "");
};

/** The file's new text with the field set (an empty value removes it, so the template's default applies). */
export const writeField = (t: Target, field: Field, text: string, value: string, format: Collection["format"] = "yaml-frontmatter") => {
  if (t.kind === "settings") {
    const all = text.trim() ? JSON.parse(text) : {};
    set(all, settingsPath(t, field), value);
    return `${JSON.stringify(all, null, 2)}\n`;
  }
  const data = parse(text, format);
  if (value) data[t.key] = value;
  else delete data[t.key];
  return stringify(data, format);
};

/** AI crawlers by what they do (robots.txt user agents). */
export const BOTS = {
  search: ["OAI-SearchBot", "PerplexityBot", "Claude-SearchBot"],
  assistants: ["ChatGPT-User", "Claude-User", "Perplexity-User"],
  training: ["GPTBot", "Google-Extended", "ClaudeBot", "CCBot", "Applebot-Extended", "Bytespider", "meta-externalagent"],
} as const;

/** robots.txt groups by user agent, for the toggles. */
const groups = (src: string) =>
  src
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .map((g) => g.trim())
    .filter(Boolean);
/** Is `bot` blocked (a group naming it with Disallow: /)? */
export const blocked = (src: string, bot: string) => groups(src).some((g) => new RegExp(`^user-agent:\\s*${bot}\\s*$`, "im").test(g) && /^disallow:\s*\/\s*$/im.test(g));
/** robots.txt with each of `bots` blocked or allowed: its own one-bot group is added or removed; other groups stay. */
export const setBots = (src: string, bots: readonly string[], allow: boolean) => {
  const kept = groups(src).filter((g) => !bots.some((b) => new RegExp(`^user-agent:\\s*${b}\\s*\\ndisallow:\\s*/\\s*$`, "i").test(g)));
  const add = allow ? [] : bots.map((b) => `User-agent: ${b}\nDisallow: /`);
  return `${[...kept, ...add].join("\n\n")}\n`;
};
export const defaultRobots = (sitemap: string | null) => `User-agent: *\nAllow: /\n${sitemap ? `\nSitemap: ${sitemap}\n` : ""}`;
