/** Studio: the admin screens a site really has, for the Repo sidebar and for the chat to open in the admin frame. */
import { ASTRO_CONFIGS, PAGES_COLLECTION } from "./detect.ts";
import type { Key } from "./i18n.ts";
import { isPage } from "./menulinks.ts";
import { SETTINGS_COLLECTION } from "./pagesettings.ts";

export type ScreenKind = "tasks" | "pages" | "collection" | "data" | "reviews" | "menus" | "redirects" | "comments" | "seo" | "plugins" | "media" | "library" | "actions" | "configure" | "settings";
export type Screen = { path: string; label: string; kind: ScreenKind };

/** The parts of a Site the screens depend on, plus what the caller looks up (menus, plugins, a workspace the user manages). */
export type ScreenSite = {
  owner: string;
  repo: string;
  branch: string;
  canEdit: boolean;
  canAdmin: boolean;
  isAstro: boolean;
  schema: { collections: { name: string; label: string; data?: unknown }[]; media: { name: string; label: string }[] };
  config: { publishing: { mode: string }; libraries: { key: string; name: string; source: unknown }[] };
  tree: { entries: { path: string; type: string }[] };
  sha: (path: string) => unknown;
  hasMenus: boolean;
  plugins: Set<string>;
  /** Workspace id when the user manages one, else null. */
  workspace: string | null;
};

/** In sidebar order. Paths are links: site pages, or `?…` dialogs opened over the site's admin home. */
export const adminScreens = (site: ScreenSite, t: (key: Key) => string): Screen[] => {
  const base = `/${site.owner}/${site.repo}/${encodeURIComponent(site.branch)}`;
  const hasPages = site.tree.entries.some((e) => e.type === "blob" && isPage(e.path));
  const on = (ok: unknown, ...screens: Screen[]) => (ok ? screens : []);
  const { collections } = site.schema;
  return [
    { path: `${base}/tasks`, label: t("nav.tasks"), kind: "tasks" },
    ...on(hasPages, { path: `${base}/pages`, label: t("nav.pages"), kind: "pages" }),
    // The menus collection has its own page under Manage.
    ...collections.filter((c) => !c.data && c.name !== PAGES_COLLECTION && !(c.name === "menus" && site.hasMenus)).map((c): Screen => ({ path: `${base}/collection/${c.name}`, label: c.label, kind: "collection" })),
    ...collections.filter((c) => c.data && !(c.name === "menuLocations" && site.hasMenus) && c.name !== SETTINGS_COLLECTION).map((c): Screen => ({ path: `${base}/collection/${c.name}`, label: c.label, kind: "data" })),
    ...on(site.config.publishing.mode === "review", { path: `${base}/reviews`, label: t("nav.reviews"), kind: "reviews" }),
    // Menus on every Astro site (the page explains how a theme gets menus); Redirects need an astro.config.
    ...on(site.isAstro && site.canEdit, { path: `${base}/menus`, label: t("nav.menus"), kind: "menus" }),
    ...on(site.canAdmin && ASTRO_CONFIGS.some((p) => site.sha(p)), { path: `${base}/redirects`, label: t("nav.redirects"), kind: "redirects" }),
    ...on(site.plugins.has("comments") && site.canEdit, { path: `${base}/comments`, label: t("nav.comments"), kind: "comments" }),
    ...on(site.plugins.has("seo") && site.canEdit, { path: `${base}/seo`, label: "Gitupcms Marketing", kind: "seo" }),
    ...on(site.canAdmin, { path: `${base}/plugins`, label: t("nav.allPlugins"), kind: "plugins" }),
    ...site.schema.media.map((m): Screen => ({ path: `${base}/media/${m.name}`, label: m.label, kind: "media" })),
    ...site.config.libraries.filter((l) => typeof l.source === "object").map((l): Screen => ({ path: `${base}/media/${l.key}`, label: l.name, kind: "library" })),
    ...on(site.canAdmin, { path: `${base}/actions`, label: t("nav.actions"), kind: "actions" }, { path: "?configure=site", label: t("nav.configuration"), kind: "configure" }),
    ...on(site.workspace, { path: `?settings=general&workspace=${site.workspace}`, label: t("nav.settings"), kind: "settings" }),
  ];
};

/** The AI's `admin` answer, kept only when it is one of the site's screens. */
export const adminScreen = (screens: Screen[], value: unknown) => {
  const path = typeof value === "string" ? value.trim() : "";
  return screens.find((s) => s.path === path || s.path === path.replace(/\/$/, ""))?.path ?? null;
};
