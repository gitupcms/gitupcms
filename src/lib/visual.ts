/** Visual editor: which site to preview, its routes, and which source files render a piece of the page. */
import { db } from "./db.ts";
import { extensionOf, type TreeEntry } from "./detect.ts";
import { HttpError, readBlobs } from "./github.ts";
import { sitePaths } from "./manage.ts";
import { matchRoute } from "./route.ts";
import type { Key } from "./i18n";
import type { Site } from "./site";
import { countText, countWholeText } from "./textedit.ts";

const SOURCE_EXT = new Set(["astro", "tsx", "jsx", "ts", "js", "mjs", "md", "mdx", "mdoc", "json", "yaml", "yml", "html", "svelte", "vue", "css"]);
const MAX_SOURCE = 256 * 1024;

/** Files the editor may read and write: site source under src/ (and public/ html, robots.txt), never config or CI. */
export const isEditable = (path: string) => path === "public/robots.txt" || (/^(src|public)\//.test(path) && SOURCE_EXT.has(extensionOf(path)) && !path.split("/").some((s) => s === ".." || s.startsWith(".")));

export const sourceFiles = (site: Site) =>
  site.tree.entries.filter((e) => e.type === "blob" && isEditable(e.path) && (e.size ?? 0) <= MAX_SOURCE);

const getSetting = db.prepare("SELECT preview_url, deployed_url FROM site_setting WHERE owner = ? AND repo = ?");
const putSetting = db.prepare(
  "INSERT INTO site_setting (owner, repo, preview_url) VALUES (?, ?, ?) ON CONFLICT (owner, repo) DO UPDATE SET preview_url = excluded.preview_url",
);
const putDeployed = db.prepare(
  "INSERT INTO site_setting (owner, repo, deployed_url, preview_url) VALUES (?, ?, ?, ?) ON CONFLICT (owner, repo) DO UPDATE SET deployed_url = excluded.deployed_url, preview_url = COALESCE(NULLIF(preview_url, ''), excluded.preview_url)",
);

const getTrigger = db.prepare("SELECT git_trigger_uuid FROM site_setting WHERE owner = ? AND repo = ?");
const putTrigger = db.prepare(
  "INSERT INTO site_setting (owner, repo, git_trigger_uuid) VALUES (?, ?, ?) ON CONFLICT (owner, repo) DO UPDATE SET git_trigger_uuid = excluded.git_trigger_uuid",
);

/** Saved Cloudflare Workers Builds trigger UUID for the site, if any. */
export const gitTriggerUuid = (site: Site): string | null =>
  (getTrigger.get(site.owner, site.repo) as { git_trigger_uuid: string | null } | undefined)?.git_trigger_uuid ?? null;
export const saveGitTrigger = (site: Site, uuid: string) => putTrigger.run(site.owner, site.repo, uuid);

export const savePreviewUrl = (site: Site, url: string | null) => putSetting.run(site.owner, site.repo, url);
export const saveDeployedUrl = (site: Site, url: string | null) => putDeployed.run(site.owner, site.repo, url, null);
/** A finished deploy: records deployed_url and fills an empty preview_url with it (a saved preview stays). */
export const saveDeployResult = (site: Site, url: string) => putDeployed.run(site.owner, site.repo, url, url);

/** The last Cloudflare deploy address, without the saved-preview fallback. */
export const deployedUrl = async (site: Site): Promise<string | null> => {
  const row = getSetting.get(site.owner, site.repo) as { deployed_url: string | null } | undefined;
  return row?.deployed_url ?? null;
};

/** Saved URL, else the repo's website, else the last deploy, else `site` from astro.config (placeholders skipped). */
export const previewUrl = async (site: Site): Promise<string | null> => {
  const row = getSetting.get(site.owner, site.repo) as { preview_url: string | null; deployed_url: string | null } | undefined;
  if (row?.preview_url) return row.preview_url;
  if (site.homepage) return site.homepage;
  if (row?.deployed_url) return row.deployed_url;
  const config = site.tree.entries.find((e) => /^astro\.config\.(m?[jt]s|cjs)$/.test(e.path));
  if (!config) return null;
  const text = (await readBlobs(site.octokit, site.owner, site.repo, [config])).get(config.path) ?? "";
  const url = /\bsite\s*:\s*["'`](https?:\/\/[^"'`]+)["'`]/.exec(text)?.[1];
  return url && !/example\.(com|org)|localhost/.test(url) ? url : null;
};

export const checkPreviewUrl = (value: unknown, t: (key: Key) => string) => {
  if (value === null || value === "") return null;
  try {
    const url = new URL(String(value));
    if (url.protocol === "http:" || url.protocol === "https:") return url.origin + url.pathname.replace(/\/$/, "");
  } catch {}
  throw new HttpError(t("visual.err.previewScheme"), 400);
};

/** Static routes from src/pages, for the page picker. Dynamic routes are left to the address bar. */
export const routes = (site: Site) =>
  site.tree.entries
    .filter((e) => e.type === "blob" && /^src\/pages\/.+\.(astro|md|mdx|html)$/.test(e.path) && !/[[\]]/.test(e.path) && !/\/_|^src\/pages\/(404|500)\./.test(e.path))
    .map((e) => e.path.slice("src/pages".length).replace(/\.(astro|md|mdx|html)$/, "").replace(/\/index$/, "/") || "/")
    .map((r) => (r.endsWith("/") ? r : `${r}/`))
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));

/** The src/pages file that renders `path` (translated sections, `/tr/hizmetler/x/`, included). */
export const routeFile = async (site: Site, path: string) =>
  matchRoute(site.tree.entries.filter((e) => e.type === "blob" && /^src\/pages\/.+\.(astro|md|mdx)$/.test(e.path)).map((e) => e.path), path, await sitePaths(site));

/** `/Users/me/site/src/components/Hero.astro` (from astro dev) -> `src/components/Hero.astro`. */
export const repoPathOf = (site: Site, file: string) => {
  const norm = file.replace(/\\/g, "/");
  const i = norm.lastIndexOf("/src/");
  const path = i >= 0 ? norm.slice(i + 1) : norm.replace(/^\/+/, "");
  return site.sha(path) ? path : null;
};

/** Source files that contain `text`, unique matches first. */
export const locateText = async (site: Site, text: string, files: TreeEntry[] = sourceFiles(site).filter((e) => !e.path.endsWith(".css"))) => {
  const contents = await readBlobs(site.octokit, site.owner, site.repo, files);
  return files
    .map((f) => ({ path: f.path, count: countText(contents.get(f.path) ?? "", text, f.path), whole: countWholeText(contents.get(f.path) ?? "", text, f.path) }))
    .filter((r) => r.count > 0)
    .sort((a, b) => a.count - b.count);
};
