/** The site's real page addresses, and links in Markdown checked against them: an AI guesses addresses (`/tr/…` for a default language that has no prefix). */
import { pageLanguages, pageUrl, isPage } from "./menulinks.ts";
import { matchRoute, type SectionPaths } from "./route.ts";

/** `id`: the address in English file names (`/services/heating/`), the same in every language. */
export type Address = { url: string; id: string; locale: string | null };
type I18n = { locales: string[]; defaultLocale: string; prefixDefaultLocale: boolean } | null;
export type Site = { addresses: Address[]; locales: string[]; defaultLocale: string | null; /** Whether an address that isn't listed is certainly missing. */ certain: (path: string) => boolean };

const bare = (url: string) => url.replace(/[?#].*$/, "").replace(/\/+$/, "") || "/";

/** `file`: a route with its section folders in English (canonicalFile). Pages with another parameter have no fixed address. */
export const pageAddresses = (file: string, i18n: I18n, paths: SectionPaths): Address[] => {
  const id = pageUrl(file);
  if (!isPage(file) || /[[\]]/.test(id) || /^\/(404|500)\/$/.test(id)) return [];
  const languages = pageLanguages(file, i18n, paths);
  return languages.length ? languages.map((l) => ({ url: l.url, id, locale: l.code })) : [{ url: id, id, locale: null }];
};

/** The page of an entry (`slug`: `tr/heating.md`) through its collection's [slug] route. */
export const entryAddress = (route: string, slug: string, urlSlug: unknown, i18n: I18n, paths: SectionPaths): Address => {
  const name = slug.replace(/\.[^./]+$/, "").replace(/\/index$/, "");
  const [first, ...rest] = name.split("/");
  // pageLanguages: only for a route with a language folder; it translates the section and adds the prefix.
  const language = rest.length ? pageLanguages(route, i18n, paths).find((l) => l.code === first) : undefined;
  const file = language ? rest.join("/") : name;
  const own = typeof urlSlug === "string" && urlSlug.trim() ? urlSlug.trim() : file;
  const at = (url: string, last: string) => url.replace(/\[[^\]]+\]\/$/, () => `${last}/`);
  return { url: at(language?.url ?? pageUrl(route), own), id: at(pageUrl(route), file), locale: language?.code ?? null };
};

/**
 * Whether a missing address can be told from one we can't list. `routes`: the src/pages files; `listed`: the [slug]
 * routes whose entries are in the list; `config`: astro.config's source, which may redirect the address.
 */
export const certainty = (routes: string[], listed: Set<string>, paths: SectionPaths, config: string) => (path: string) => {
  if (new RegExp(`["'\`]${bare(path).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/?["'\`]`).test(config)) return false;
  const route = matchRoute(routes, path, paths);
  if (!route || listed.has(route)) return true;
  // A static page: its folders are fixed, apart from the language and the translated sections.
  const sections = new Set(Object.values(paths).flatMap((m) => Object.keys(m)).map((k) => k.replace(/-/g, "_")));
  return [...route.matchAll(/\[(\.\.\.)?(\w+)\]/g)].every(([, , name]) => /^(locale|lang|language)$/.test(name) || sections.has(name));
};

/** The page a wrong address means, in `locale`: a needless or missing language prefix, English or another language's words, a file name. */
const meant = (path: string, locale: string | null, site: Site) => {
  const parts = bare(path).split("/").filter(Boolean);
  const named = site.locales.includes(parts[0]) ? parts.shift()! : null;
  const rest = bare(`/${parts.join("/")}`);
  const strip = (a: Address) => bare(a.locale && a.url.startsWith(`/${a.locale}/`) ? a.url.slice(a.locale.length + 1) : a.url);
  const languages = [locale, named, site.defaultLocale];
  const same = site.addresses.filter((a) => strip(a) === rest || bare(a.id) === rest);
  const last = parts.at(-1);
  const loose = last ? site.addresses.filter((a) => bare(a.url).endsWith(`/${last}`) || bare(a.id).endsWith(`/${last}`)) : [];
  const ids = new Set((same.length ? same : loose).map((a) => a.id));
  if (ids.size !== 1) return null;
  const [id] = ids;
  const all = site.addresses.filter((a) => a.id === id);
  return all.find((a) => a.locale === null) ?? all.find((a) => a.locale === languages.find((l) => l !== null)) ?? null;
};

const LINK = /(\]\(<?|\bhref=["'])(\/(?!\/)[^\s)"'<>]*)/g;

/** Whether the site certainly has no page at this address. */
export const isMissing = (path: string, site: Site) => !site.addresses.some((a) => bare(a.url) === bare(path)) && site.certain(path);

/**
 * Corrects the links of a Markdown file that lead nowhere; ones that were already in `before` stay as they are.
 * `dead`: links to a page the site doesn't have; with `apply` their text stays, without the link. `correct` leaves them.
 */
export const fixLinks = (text: string, before: string, locale: string | null, site: Site) => {
  const old = new Set([...before.matchAll(LINK)].map((m) => m[2]));
  const known = new Set(site.addresses.map((a) => bare(a.url)));
  const fixed = new Map<string, string>();
  const dead = new Set<string>();
  for (const [, , link] of text.matchAll(LINK)) {
    if (old.has(link) || known.has(bare(link)) || /\.\w+$/.test(bare(link)) || !site.certain(link)) continue;
    const to = meant(link, locale, site);
    if (to) fixed.set(link, to.url + (/[?#].*$/.exec(link)?.[0] ?? ""));
    else dead.add(link);
  }
  const correct = (s: string) => s.replace(LINK, (m, open: string, link: string) => (fixed.has(link) ? open + fixed.get(link) : m));
  const apply = (s: string) => correct(s.replace(/(?<!!)\[([^\]]*)\]\(<?(\/[^\s)>]*)>?(?:\s+"[^"]*")?\)/g, (m, label: string, link: string) => (dead.has(link) ? label : m)));
  return { apply, correct, fixed, dead: [...dead] };
};
