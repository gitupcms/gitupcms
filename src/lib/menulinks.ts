/** Links the Menus screen offers: the site's pages and the entries of collections that have a page. */
import { knownLanguage } from "./i18nkit.ts";

export type MenuLink = { label: string; href: string; locale?: string };

const LOCALE_PARAM = /^\[(\.\.\.)?(locale|lang|language)\]$/;
const PAGE = /^src\/pages\/(?!(.*\/)?_).+\.(astro|md|mdx)$/;
/** A src/pages file's URL segments, without a language parameter (links starting with / stay in the reader's language). */
const segments = (path: string) => path.replace(/^src\/pages\/|\.(astro|md|mdx)$/g, "").split("/").filter((s) => !LOCALE_PARAM.test(s)).filter((s, i, all) => s !== "index" || i < all.length - 1);
const url = (segs: string[]) => (segs.length ? `/${segs.join("/")}/` : "/");
const title = (s: string) => s.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());

/** A file Astro turns into a page (src/pages, not `_`-prefixed). */
export const isPage = (path: string) => PAGE.test(path);
/** A page file's URL, parameters kept (`/blog/[slug]/`); a language parameter is left out. */
export const pageUrl = (path: string) => url(segments(path));

/**
 * A page's address in each language of astro.config's i18n, when its first folder is a language parameter
 * (`src/pages/[...locale]/about.astro`); [] otherwise. The default language is prefixed with prefixDefaultLocale.
 * `paths` (src/content/paths.json) translates the first section: `/services/` is `/tr/hizmetler/` in tr.
 */
export const pageLanguages = (path: string, i18n: { locales: string[]; defaultLocale: string; prefixDefaultLocale: boolean } | null, paths: Record<string, Record<string, string>> = {}) => {
  if (!i18n || i18n.locales.length < 2 || !LOCALE_PARAM.test(path.split("/")[2] ?? "")) return [];
  const url = pageUrl(path);
  return i18n.locales.map((code) => {
    const isDefault = code === i18n.defaultLocale;
    const own = url.replace(/^\/([^/]+)/, (m, s: string) => (Object.hasOwn(paths, code) && Object.hasOwn(paths[code], s) ? `/${paths[code][s]}` : m));
    return { code, default: isDefault, url: isDefault && !i18n.prefixDefaultLocale ? own : `/${code}${own}` };
  });
};

/** A page's name from its file: "src/pages/[...locale]/about-us.astro" → "About us", the index → "Home". */
export const pageName = (path: string) => {
  const segs = segments(path).filter((s) => !/[[\]]/.test(s));
  return segs.length ? title(segs.at(-1)!) : "Home";
};

/** The site's pages without a parameter (other than the language) as menu links. */
export const pageLinks = (paths: string[]): MenuLink[] => {
  const seen = new Set<string>();
  return paths
    .filter((p) => PAGE.test(p))
    .map(segments)
    .filter((segs) => !segs.some((s) => /[[\]]/.test(s)) && !/^(404|500)$/.test(segs.join("/")))
    .sort((a, b) => a.length - b.length || a.join("/").localeCompare(b.join("/")))
    .map((segs) => ({ label: segs.length ? title(segs.at(-1)!) : "Home", href: url(segs) }))
    .filter((l) => !seen.has(l.href) && seen.add(l.href));
};

/** The route that shows one entry: a page ending in [slug] or [...slug] with no other parameter but the language. */
export const isEntryRoute = (path: string) => {
  if (!PAGE.test(path)) return false;
  const segs = segments(path);
  return /^\[(\.\.\.)?[a-z]+\]$/i.test(segs.at(-1) ?? "") && !segs.slice(0, -1).some((s) => /[[\]]/.test(s));
};

/**
 * The [slug] route that shows a collection: it names it in quotes. A page can also name others it only lists (a
 * location page lists the services), so the route in the collection's own folder wins, then the one whose
 * getStaticPaths names it.
 */
export const collectionRoute = <R extends { route: string; source: string }>(routes: R[], name: string): R | undefined => {
  const quoted = new RegExp(`["'\`]${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`);
  const named = routes.filter((r) => quoted.test(r.source));
  return named.find((r) => r.route.split("/").at(-2) === name) ?? named.find((r) => quoted.test(/getStaticPaths[\s\S]{0,600}/.exec(r.source)?.[0] ?? "")) ?? named[0];
};

/** An entry's link through its route; a leading language folder (`en/welcome.md`) becomes the link's locale. */
export const entryLink = (route: string, file: string, label: unknown): MenuLink => {
  let slug = file.replace(/\.[^./]+$/, "").replace(/\/index$/, "");
  let locale: string | undefined;
  const [first, ...rest] = slug.split("/");
  if (rest.length && knownLanguage(first)) [locale, slug] = [first, rest.join("/")];
  return { label: typeof label === "string" && label.trim() ? label : title(slug.split("/").at(-1)!), href: url([...segments(route).slice(0, -1), slug]), ...(locale && { locale }) };
};
