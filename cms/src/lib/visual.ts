/** Visual editor: which site to preview, its routes, and which source files render a piece of the page. */
import { db } from "./db";
import { extensionOf, type TreeEntry } from "./detect";
import { HttpError, readBlobs } from "./github";
import type { Site } from "./site";
import { countText, countWholeText } from "./textedit";

const SOURCE_EXT = new Set(["astro", "tsx", "jsx", "ts", "js", "mjs", "md", "mdx", "mdoc", "json", "yaml", "yml", "html", "svelte", "vue"]);
const MAX_SOURCE = 256 * 1024;

/** Files the editor may read and write: site source under src/ (and public/ html), never config or CI. */
export const isEditable = (path: string) => /^(src|public)\//.test(path) && SOURCE_EXT.has(extensionOf(path)) && !path.split("/").some((s) => s === ".." || s.startsWith("."));

export const sourceFiles = (site: Site) =>
  site.tree.entries.filter((e) => e.type === "blob" && isEditable(e.path) && (e.size ?? 0) <= MAX_SOURCE);

const getSetting = db.prepare("SELECT preview_url FROM site_setting WHERE owner = ? AND repo = ?");
const putSetting = db.prepare(
  "INSERT INTO site_setting (owner, repo, preview_url) VALUES (?, ?, ?) ON CONFLICT (owner, repo) DO UPDATE SET preview_url = excluded.preview_url",
);

export const savePreviewUrl = (site: Site, url: string | null) => putSetting.run(site.owner, site.repo, url);

/** Saved URL, else the repo's website, else `site` from astro.config (placeholders skipped). */
export const previewUrl = async (site: Site): Promise<string | null> => {
  const saved = (getSetting.get(site.owner, site.repo) as { preview_url: string | null } | undefined)?.preview_url;
  if (saved) return saved;
  if (site.homepage) return site.homepage;
  const config = site.tree.entries.find((e) => /^astro\.config\.(m?[jt]s|cjs)$/.test(e.path));
  if (!config) return null;
  const text = (await readBlobs(site.octokit, site.owner, site.repo, [config])).get(config.path) ?? "";
  const url = /\bsite\s*:\s*["'`](https?:\/\/[^"'`]+)["'`]/.exec(text)?.[1];
  return url && !/example\.(com|org)|localhost/.test(url) ? url : null;
};

export const checkPreviewUrl = (value: unknown) => {
  if (value === null || value === "") return null;
  try {
    const url = new URL(String(value));
    if (url.protocol === "http:" || url.protocol === "https:") return url.origin + url.pathname.replace(/\/$/, "");
  } catch {}
  throw new HttpError("Preview URL must start with http:// or https://.", 400);
};

/** Static routes from src/pages, for the page picker. Dynamic routes are left to the address bar. */
export const routes = (site: Site) =>
  site.tree.entries
    .filter((e) => e.type === "blob" && /^src\/pages\/.+\.(astro|md|mdx|html)$/.test(e.path) && !/[[\]]/.test(e.path) && !/\/_|^src\/pages\/(404|500)\./.test(e.path))
    .map((e) => e.path.slice("src/pages".length).replace(/\.(astro|md|mdx|html)$/, "").replace(/\/index$/, "/") || "/")
    .map((r) => (r.endsWith("/") ? r : `${r}/`))
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));

/** The src/pages file that renders `path`, trying static files before [param] routes. */
export const routeFile = (site: Site, path: string) => {
  const clean = path.split(/[?#]/)[0].replace(/^\/+|\/+$/g, "");
  const files = site.tree.entries.filter((e) => e.type === "blob" && /^src\/pages\/.+\.(astro|md|mdx)$/.test(e.path)).map((e) => e.path);
  const strip = (p: string) => p.slice("src/pages/".length).replace(/\.(astro|md|mdx)$/, "").replace(/(^|\/)index$/, "");
  const exact = files.find((f) => strip(f) === clean);
  if (exact) return exact;
  const parts = clean.split("/");
  return (
    files.find((f) => {
      const route = strip(f).split("/");
      if (route.at(-1)?.startsWith("[...")) return parts.length >= route.length - 1 && route.slice(0, -1).every((r, i) => r === parts[i] || /^\[.+\]$/.test(r));
      return route.length === parts.length && route.every((r, i) => r === parts[i] || /^\[.+\]$/.test(r));
    }) ?? null
  );
};

/** `/Users/me/site/src/components/Hero.astro` (from astro dev) -> `src/components/Hero.astro`. */
export const repoPathOf = (site: Site, file: string) => {
  const norm = file.replace(/\\/g, "/");
  const i = norm.lastIndexOf("/src/");
  const path = i >= 0 ? norm.slice(i + 1) : norm.replace(/^\/+/, "");
  return site.sha(path) ? path : null;
};

/** Source files that contain `text`, unique matches first. */
export const locateText = async (site: Site, text: string, files: TreeEntry[] = sourceFiles(site)) => {
  const contents = await readBlobs(site.octokit, site.owner, site.repo, files);
  return files
    .map((f) => ({ path: f.path, count: countText(contents.get(f.path) ?? "", text), whole: countWholeText(contents.get(f.path) ?? "", text) }))
    .filter((r) => r.count > 0)
    .sort((a, b) => a.count - b.count);
};
