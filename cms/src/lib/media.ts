/**
 * Media library: files under a media folder with size, last commit date, the
 * entries and source files that use them, and details (title, alt, ...) kept
 * in SQLite so they can change without a commit.
 */

import { db } from "./db.ts";
import { collectionFiles, extensionOf, formatFor, type Media } from "./detect.ts";
import { lastCommitDates, readBlobs, type Change } from "./github.ts";
import { parse } from "./serialization.ts";
import { toFieldValue } from "../components/editor/paths.ts";
import type { Site } from "./site.ts";

export const META_FIELDS = ["title", "alt", "caption", "credit"] as const;
export type Meta = Record<(typeof META_FIELDS)[number], string>;
export type Usage = { path: string; title: string; collection?: string; slug?: string };
export type MediaItem = Meta & { path: string; name: string; folder: string; size: number; sha: string; modified: string | null; usedIn: Usage[] };

const TEXT_EXTENSIONS = new Set(["md", "mdx", "markdown", "mdoc", "json", "yaml", "yml", "toml", "astro", "ts", "tsx", "js", "jsx", "mjs", "cjs", "css", "scss", "html", "vue", "svelte"]);
const MAX_TEXT_BYTES = 512 * 1024;
const SKIP = /(^|\/)(node_modules|dist|\.astro|\.git)\/|(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/;

export const basename = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const dirname = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
const hidden = (relative: string) => relative.split("/").some((s) => s.startsWith("."));

/** Text files that can point at media: content entries and site source, minus the media folder. */
const sourceFiles = (site: Site, media: Media) =>
  site.tree.entries.filter(
    (e) => e.type === "blob" && TEXT_EXTENSIONS.has(extensionOf(e.path)) && (e.size ?? 0) <= MAX_TEXT_BYTES && !SKIP.test(e.path) && !e.path.startsWith(`${media.input}/`),
  );

export const mediaEntries = (site: Site, media: Media) => {
  const prefix = `${media.input}/`;
  return site.tree.entries.filter((e) => e.type === "blob" && e.path.startsWith(prefix) && !hidden(e.path.slice(prefix.length)));
};

export const mediaFolders = (site: Site, media: Media) => {
  const prefix = `${media.input}/`;
  return site.tree.entries
    .filter((e) => e.type === "tree" && e.path.startsWith(prefix) && !hidden(e.path.slice(prefix.length)))
    .map((e) => e.path.slice(prefix.length))
    .sort();
};

const metaRows = db.prepare("SELECT path, title, alt, caption, credit FROM media_meta WHERE owner = ? AND repo = ?");

export const mediaLibrary = async (site: Site, media: Media) => {
  const files = mediaEntries(site, media);
  const sources = sourceFiles(site, media);
  const [texts, dates] = await Promise.all([
    readBlobs(site.octokit, site.owner, site.repo, sources),
    lastCommitDates(site.octokit, site.owner, site.repo, site.branch, files),
  ]);

  // Entries link to the editor with their title; other files show their path.
  const entries = new Map<string, Usage>();
  for (const c of site.schema.collections) {
    for (const f of collectionFiles(site.tree.entries, c)) {
      const slug = f.path.slice(c.path.length + 1);
      let title = slug;
      try {
        title = String(parse(texts.get(f.path) ?? "", formatFor(extensionOf(f.path)))[c.primary] || slug);
      } catch {}
      entries.set(f.path, { path: f.path, title, collection: c.name, slug });
    }
  }

  const meta = new Map((metaRows.all(site.owner, site.repo) as (Meta & { path: string })[]).map((m) => [m.path, m]));
  const prefix = `${media.input}/`;
  const items: MediaItem[] = files.map((f) => {
    const name = basename(f.path);
    // Matching the file name (not the exact path) can over-count, which keeps "Clean up unused" on the safe side.
    const usedIn = sources.filter((s) => texts.get(s.path)?.includes(name)).map((s) => entries.get(s.path) ?? { path: s.path, title: s.path });
    const m = meta.get(f.path);
    return {
      path: f.path,
      name,
      folder: dirname(f.path.slice(prefix.length)),
      size: f.size ?? 0,
      sha: f.sha,
      modified: dates.get(f.path) ?? null,
      title: m?.title ?? "",
      alt: m?.alt ?? "",
      caption: m?.caption ?? "",
      credit: m?.credit ?? "",
      usedIn,
    };
  });
  return { input: media.input, output: media.output, folders: mediaFolders(site, media), items };
};

/**
 * Changes that point references at `from` to `to` in every text file. Matches the
 * form the editor writes (`/images/a.png` for public files, `../assets/a.png` otherwise).
 * shortcut: alias imports like `@/assets/a.png` are not rewritten, add alias resolution if sites use them.
 */
export const rewriteReferences = async (site: Site, media: Media, from: string, to: string): Promise<Change[]> => {
  const name = basename(from);
  const sources = sourceFiles(site, media);
  const texts = await readBlobs(site.octokit, site.owner, site.repo, sources);
  const changes: Change[] = [];
  for (const s of sources) {
    const text = texts.get(s.path);
    if (!text?.includes(name)) continue;
    const before = toFieldValue(from, s.path, media);
    if (!text.includes(before)) continue;
    changes.push({ path: s.path, content: Buffer.from(text.split(before).join(toFieldValue(to, s.path, media))).toString("base64") });
  }
  return changes;
};

export const saveMeta = (owner: string, repo: string, path: string, meta: Meta) =>
  db
    .prepare(
      `INSERT INTO media_meta (owner, repo, path, title, alt, caption, credit) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (owner, repo, path) DO UPDATE SET title = excluded.title, alt = excluded.alt, caption = excluded.caption, credit = excluded.credit`,
    )
    .run(owner, repo, path, meta.title, meta.alt, meta.caption, meta.credit);

export const moveMeta = (owner: string, repo: string, from: string, to: string) =>
  db.prepare("UPDATE OR REPLACE media_meta SET path = ? WHERE owner = ? AND repo = ? AND path = ?").run(to, owner, repo, from);

export const deleteMeta = (owner: string, repo: string, paths: string[]) => {
  const del = db.prepare("DELETE FROM media_meta WHERE owner = ? AND repo = ? AND path = ?");
  for (const p of paths) del.run(owner, repo, p);
};

/** `dir/name.ext`, or `dir/name-1.ext`, ... when taken. */
export const freePath = (exists: (path: string) => unknown, dir: string, name: string) => {
  const dot = name.lastIndexOf(".");
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  let path = `${dir}/${name}`;
  for (let i = 1; exists(path); i++) path = `${dir}/${base}-${i}${ext}`;
  return path;
};
