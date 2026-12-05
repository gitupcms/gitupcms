/**
 * Location pages added to a built site later (Configure site → "Add location pages"), when the chat built it
 * without them or the owner serves more places now. The pure parts; the endpoint
 * (api/[owner]/[repo]/[branch]/locations.ts) reads the site, writes the pages and opens the pull request.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { COUNTRY_CODES, countryCode, countryForLocale, type CountryCode } from "./areas.ts";
import type { Business } from "./sitecopy.ts";

/** Where an Astro site declares its content collections. */
export const CONTENT_CONFIGS = ["src/content.config.ts", "src/content.config.mts", "src/content.config.js", "src/content.config.mjs", "src/content/config.ts"];

/** Whether the site can have location pages: its content config declares the `locations` collection and a page route under a `locations` folder renders it. */
export const supportsLocations = (paths: string[], contentConfig: string | null) =>
  Boolean(contentConfig && /\blocations\s*=\s*defineCollection\(|["'`]\.\/src\/content\/locations["'`/]/.test(contentConfig)) &&
  paths.some((p) => /^src\/pages\/(?:.+\/)?\[?locations\]?\/[^/]+\.astro$/.test(p));

/** The menu label of the location pages, as the templates have it. */
const LABELS: Record<string, string> = { en: "Locations", de: "Standorte", fr: "Emplacements", es: "Ubicaciones", pt: "Locais", it: "Posizioni", tr: "Konumlar", ar: "المواقع" };
export const locationsLabel = (locale: string) => LABELS[locale.toLowerCase().split(/[-_]/)[0]] ?? LABELS.en;

const HREF = "/locations/";
type Link = { label?: unknown; href?: unknown; children?: unknown };
const isLinks = (v: unknown): v is Link[] => Array.isArray(v) && v.length > 0 && v.every((x) => x && typeof x === "object" && typeof (x as Link).href === "string");
const hasLocations = (list: Link[]) => list.some((l) => String(l.href).startsWith("/locations"));
/** After the list's last contact link (where the templates have it), else at the end. */
const insert = (list: Link[], label: string) => {
  const at = list.map((l) => l.href).lastIndexOf("/contact/");
  list.splice(at < 0 ? list.length : at + 1, 0, { label, href: HREF });
};

/**
 * Puts the `/locations/` link back where the templates have it: under each menu's About item (`menus/<locale>.json`,
 * the About mega menu's links) and in the footer column of `site/<locale>.json` that links to the about page.
 * Changes both in place; returns whether it added a link. A list that already links to the locations keeps its own.
 */
export const restoreLocationLinks = (menus: Record<string, unknown> | null, site: Record<string, any> | null, label: string) => {
  let added = false;
  for (const list of Object.values(menus ?? {}))
    if (isLinks(list))
      for (const item of list)
        if (item.href === "/about/" && isLinks(item.children) && !hasLocations(item.children)) {
          insert(item.children, label);
          added = true;
        }
  const columns = site?.footer?.columns;
  if (Array.isArray(columns))
    for (const column of columns)
      if (isLinks(column?.links) && column.links.some((l: Link) => l.href === "/about/") && !hasLocations(column.links)) {
        insert(column.links, label);
        added = true;
      }
  return added;
};

const readJson = (file: string) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null);

/** restoreLocationLinks for each locale's menus and site texts in `dir`; a file without a new link is left as it is. */
export const restoreLocationFiles = (dir: string, locales: string[]) => {
  const content = join(dir, "src", "content");
  for (const locale of locales) {
    const menusFile = join(content, "menus", `${locale}.json`);
    const siteFile = join(content, "site", `${locale}.json`);
    const menus = readJson(menusFile);
    const site = readJson(siteFile);
    const before = [JSON.stringify(menus), JSON.stringify(site)];
    if (!restoreLocationLinks(menus, site, locationsLabel(locale))) continue;
    if (JSON.stringify(menus) !== before[0]) writeFileSync(menusFile, `${JSON.stringify(menus, null, 2)}\n`);
    if (JSON.stringify(site) !== before[1]) writeFileSync(siteFile, `${JSON.stringify(site, null, 2)}\n`);
  }
};

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The business the site is about, as the AI writes its location pages: settings (brand, address), site texts and its service titles. */
export const siteBusiness = (settings: Record<string, any> | null, site: Record<string, any> | null, services: string[]): Business => ({
  name: text(settings?.brand) || text(site?.meta?.title) || "the business",
  category: "",
  address: text(settings?.address),
  rating: "",
  reviews: "",
  userReviews: [],
  services,
  description: text(site?.meta?.description) || text(site?.about?.text) || text(site?.mega?.about?.text),
  manual: true,
  keepReviews: true,
});

/** The country the card opens on: a country code in the settings, a country named in the address, else the site's default language (tr → TR); OTHER when none fits. */
export const guessCountry = (settings: Record<string, any> | null, defaultLocale: string): CountryCode => {
  const set = countryCode(text(settings?.country));
  if (set) return set;
  const address = text(settings?.address).toLocaleLowerCase();
  if (address)
    for (const lang of ["en", defaultLocale]) {
      try {
        const names = new Intl.DisplayNames([lang], { type: "region" });
        const hit = COUNTRY_CODES.find((c) => c !== "OTHER" && new RegExp(`(^|[\\s,])${names.of(c)!.toLocaleLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[\\s,])`, "u").test(address));
        if (hit) return hit;
      } catch {}
    }
  return countryForLocale(defaultLocale);
};

/** A new review branch each time (gitupcms/… shows on the Reviews page). */
export const locationsBranch = (now = Date.now()) => `gitupcms/locations-${now.toString(36)}`;
