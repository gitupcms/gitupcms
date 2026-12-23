/** What the Manage pages (Menus, Redirects) find in a site. */
import { createHash } from "node:crypto";
import { ASTRO_CONFIGS, PAGES_COLLECTION, type Collection } from "./detect.ts";
import { commitFiles, readBlobs } from "./github.ts";
import { materialize, toLocations } from "./menulocations.ts";
import { readAstroConfig } from "./configedit.ts";
import { collectionRoute, entryLink, isEntryRoute, pageLinks } from "./menulinks.ts";
import { certainty, entryAddress, pageAddresses, type Address, type Site as LinkSite } from "./pagelinks.ts";
import { parse } from "./serialization.ts";
import { canonicalFile, SECTION_PATHS, sectionPaths } from "./route.ts";
import type { Site } from "./site";

/** astro.config's path and source. */
export const astroConfig = async (site: Site) => {
  const path = ASTRO_CONFIGS.find((p) => site.sha(p)) ?? null;
  const entry = site.tree.entries.find((e) => e.path === path);
  return { path, source: entry ? ((await readBlobs(site.octokit, site.owner, site.repo, [entry])).get(entry.path) ?? null) : null };
};

/** Astro's custom 404 page (src/pages/404.*), if the site has one. */
export const notFoundPage = (site: Site) => site.tree.entries.find((e) => e.type === "blob" && /^src\/pages\/404\.(astro|md|mdx|html)$/.test(e.path))?.path ?? null;

/** Files of the site's `menus` collection (JSON, one per language); empty when it has none. */
export const menuFiles = (site: Site) => {
  const c = site.schema.collections.find((c) => c.name === "menus" && c.extension === "json");
  return c ? site.tree.entries.filter((e) => e.type === "blob" && e.path.startsWith(`${c.path}/`) && e.path.endsWith(".json")).map((e) => e.path).sort() : [];
};

/**
 * The display locations file (`{ "header": { "menu": "main" } }`): the theme's `menuLocations` file() collection
 * (`theme`: true), else the same file next to the menus folder, which the CMS keeps and copies into the keys the
 * theme reads (menulocations.ts); adding the collection to the theme later makes the theme read it directly.
 * null when the site has no menus.
 */
export const locationsFile = (site: Site) => {
  const c = site.schema.collections.find((c) => c.name === "menuLocations" && c.data && typeof c.pattern === "string");
  if (c) return { path: `${c.path}/${c.pattern}`, theme: true };
  const menus = site.schema.collections.find((c) => c.name === "menus" && c.extension === "json");
  return menus ? { path: [...menus.path.split("/").slice(0, -1), "menu-locations.json"].join("/"), theme: false } : null;
};

/** Menu settings only the CMS uses (Auto add pages), kept in the repo like everything else. */
export const MENU_SETTINGS = ".gitupcms/menus.json";

/** A JSON file of the site's tree and its sha; `value` is null when it's missing or broken. */
export const readJson = async (site: Site, path: string): Promise<{ sha: string | null; value: any }> => {
  const entry = site.tree.entries.find((e) => e.type === "blob" && e.path === path);
  if (!entry) return { sha: null, value: null };
  try {
    return { sha: site.sha(path) ?? null, value: JSON.parse((await readBlobs(site.octokit, site.owner, site.repo, [entry])).get(path) ?? "") };
  } catch {
    return { sha: site.sha(path) ?? null, value: null };
  }
};

/** The site's translated URL sections (src/content/paths.json), {} without one. */
export const sitePaths = async (site: Site) => (site.sha(SECTION_PATHS) ? sectionPaths((await readJson(site, SECTION_PATHS)).value) : {});

/** Git's blob sha of `text`: the file's sha after a commit, for the next save's conflict check. */
export const blobSha = (text: string) => {
  const bytes = Buffer.from(text, "utf8");
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
};

/**
 * What can be added to a menu: the site's pages, and the entries of every collection that has its own page.
 * shortcut: a collection's route is the [slug] page whose source names the collection in quotes; a route
 * computed some other way is missed, upgrade by reading getStaticPaths when a theme needs it.
 */
export const menuSources = async (site: Site) => {
  const routes = await entryRoutes(site);
  const collections = [];
  for (const c of site.schema.collections) {
    // Markdown pages are already in pages.
    if (c.name === "menus" || c.name === PAGES_COLLECTION) continue;
    const route = routeOf(routes, c)?.route;
    if (!route) continue;
    const entries = (await site.listEntries(c)).filter((e) => !e.error && e.data.draft !== true);
    if (entries.length) collections.push({ name: c.label, links: entries.map((e) => entryLink(route, e.slug, e.data[c.primary])) });
  }
  const paths = await sitePaths(site);
  return { pages: pageLinks(site.tree.entries.filter((e) => e.type === "blob").map((e) => canonicalFile(e.path, paths))), collections };
};

/** The [slug] pages and their source; `route` is the file with translated section folders in English, for links. */
const entryRoutes = async (site: Site) => {
  const paths = await sitePaths(site);
  const routes = site.tree.entries.filter((e) => e.type === "blob" && isEntryRoute(canonicalFile(e.path, paths)));
  const sources = await readBlobs(site.octokit, site.owner, site.repo, routes);
  return routes.map((r) => ({ path: r.path, route: canonicalFile(r.path, paths), source: sources.get(r.path) ?? "" }));
};
const routeOf = (routes: { path: string; route: string; source: string }[], c: Collection) => collectionRoute(routes, c.name);

/** Which collection each [slug] page shows: route file -> collection. */
export const routeCollections = async (site: Site) => {
  const routes = await entryRoutes(site);
  return new Map(site.schema.collections.flatMap((c) => (routeOf(routes, c) ? [[routeOf(routes, c)!.path, c] as const] : [])));
};

/** Every page address of the site, for links in content. `unsaved`: Markdown files not in the repo yet, or changed. */
export const siteAddresses = async (site: Site, unsaved = new Map<string, string>()): Promise<LinkSite> => {
  const [paths, routes, config] = await Promise.all([sitePaths(site), entryRoutes(site), astroConfig(site)]);
  const i18n = config.source ? readAstroConfig(config.source).i18n : null;
  const pages = site.tree.entries.filter((e) => e.type === "blob" && /^src\/pages\/.+\.(astro|md|mdx)$/.test(e.path)).map((e) => e.path);
  const addresses: Address[] = pages.flatMap((p) => pageAddresses(canonicalFile(p, paths), i18n, paths));
  const listed = new Set<string>();
  for (const c of site.schema.collections) {
    const route = c.data || c.name === PAGES_COLLECTION ? undefined : routeOf(routes, c);
    if (!route) continue;
    listed.add(route.path);
    const entries = new Map((await site.listEntries(c)).map((e) => [e.slug, e.data]));
    for (const [path, text] of unsaved)
      if (path.startsWith(`${c.path}/`)) {
        try {
          entries.set(path.slice(c.path.length + 1), parse(text));
        } catch {}
      }
    for (const [slug, data] of entries) if (data.draft !== true) addresses.push(entryAddress(route.route, slug, data.urlSlug, i18n, paths));
  }
  return { addresses, locales: i18n?.locales ?? [], defaultLocale: i18n?.defaultLocale ?? null, certain: certainty(pages, listed, paths, config.source ?? "") };
};

/**
 * "Auto add pages": a new entry of a collection with its own page joins the menus that have it on, at the end,
 * in the entry's language (every language when it has none). One commit; returns the changed files.
 * A new Markdown page (src/pages) joins as its own URL.
 * shortcut: only pages and entries made in this CMS outside review mode, not .astro pages (the AI Editor makes those).
 */
export const autoAddEntry = async (site: Site, c: Collection, slug: string, data: Record<string, unknown>) => {
  const autoAdd: string[] = ((await readJson(site, MENU_SETTINGS)).value?.autoAdd ?? []).filter((k: unknown) => typeof k === "string");
  if (!autoAdd.length || data.draft === true) return [];
  const loc = locationsFile(site);
  const locs = loc && !loc.theme ? toLocations((await readJson(site, loc.path)).value) : null;
  const route = c.name === PAGES_COLLECTION ? null : routeOf(await entryRoutes(site), c)?.route;
  if (c.name !== PAGES_COLLECTION && !route) return [];
  const label = typeof data[c.primary] === "string" && (data[c.primary] as string).trim();
  const link = route ? entryLink(route, slug, data[c.primary]) : { ...pageLinks([`${c.path}/${slug}`])[0], ...(label && { label }) };
  if (!link?.href) return [];
  const paths = menuFiles(site).filter((p) => !link.locale || p.endsWith(`/${link.locale}.json`));
  const texts = await readBlobs(site.octokit, site.owner, site.repo, site.tree.entries.filter((e) => paths.includes(e.path)));
  const changes = paths.flatMap((path) => {
    let menus: Record<string, any>;
    try {
      menus = JSON.parse(texts.get(path) ?? "");
    } catch {
      return [];
    }
    const keys = autoAdd.filter((k) => Array.isArray(menus?.[k]) && !menus[k].some((i: any) => i?.href === link.href));
    if (!keys.length) return [];
    for (const k of keys) menus[k] = [...menus[k], { label: link.label, href: link.href }];
    if (locs) menus = materialize(menus, locs);
    return [{ path, content: Buffer.from(`${JSON.stringify(menus, null, 2)}\n`).toString("base64") }];
  });
  if (changes.length) await commitFiles(site.octokit, { owner: site.owner, repo: site.repo, branch: site.branch, author: site.author, message: `Add ${link.href} to menus (via Gitupcms)`, changes });
  return changes.map((c) => c.path);
};
