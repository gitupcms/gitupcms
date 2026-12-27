/**
 * Template updates. A site made from a template keeps `.gitupcms/template.json`:
 * the template, its version and the hash of every file the template wrote. A later
 * template version updates only the files the site never edited, through a pull request.
 */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SECTION_PATHS } from "./route.ts";
import type { TemplateI18n } from "./templates.ts";

export const MANIFEST = ".gitupcms/template.json";
/** Folders never copied from a template. */
export const SKIP = new Set(["node_modules", "dist", ".astro", ".git", ".vercel", ".netlify"]);

/** `i18n`: the languages the site was created with (null: the template as it was). */
export type Manifest = { template: string; version: string; i18n?: TemplateI18n | null; files: Record<string, string> };
export type UpdatePlan = { update: string[]; add: string[]; skipped: { path: string; reason: string }[]; remove: string[] };

/** Git's blob sha1 of a file: the same sha a GitHub tree lists, so repo files compare without reading them. */
export const blobHash = (bytes: Buffer | string) => {
  const b = typeof bytes === "string" ? Buffer.from(bytes, "utf8") : bytes;
  return createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex");
};

/** Holds this site's comments key (written when the site is created): a template update may add it, never replace or remove it. */
const COMMENTS = "src/components/GitupcmsComments.astro";

/**
 * The site's own content, media, colours and photo credits: never compared, updated or removed. The translated URL sections (src/content/paths.json)
 * belong to the template: its page folders ([services]) need them to build.
 */
export const isSiteOwned = (path: string) => path === MANIFEST || path === "src/styles/palette.css" || path === "src/data/photo-credits.json" || (path !== SECTION_PATHS && /^(src\/content|public)\//.test(path));

const walk = (dir: string, sub = ""): string[] =>
  readdirSync(join(dir, sub), { withFileTypes: true }).flatMap((d) =>
    SKIP.has(d.name) ? [] : d.isDirectory() ? walk(dir, `${sub}${d.name}/`) : d.isFile() ? [`${sub}${d.name}`] : [],
  );

/** A template folder's version: one hash over its files' paths and contents. */
export const templateVersion = (dir: string) => {
  const hash = createHash("sha1");
  for (const path of walk(dir).sort()) hash.update(`${path} ${blobHash(readFileSync(join(dir, path)))}\n`);
  return hash.digest("hex");
};

/** The files a manifest tracks, from path → blob sha. */
export const trackedFiles = (files: Iterable<[string, string]>) => Object.fromEntries([...files].filter(([path]) => !isSiteOwned(path)).sort(([a], [b]) => a.localeCompare(b)));

/**
 * What a new template version changes in a site: files the site never edited are
 * updated, new template files added, dropped ones removed; edited files are left as they are.
 */
export const planUpdate = ({ manifest, repoFiles, newFiles }: { manifest: Manifest; repoFiles: Map<string, string>; newFiles: Map<string, { hash: string }> }): UpdatePlan => {
  const plan: UpdatePlan = { update: [], add: [], skipped: [], remove: [] };
  for (const [path, { hash }] of newFiles) {
    if (isSiteOwned(path)) continue;
    if (path === COMMENTS) {
      if (!repoFiles.has(path)) plan.add.push(path);
      continue;
    }
    const was = manifest.files[path];
    const repo = repoFiles.get(path);
    if (was === hash || repo === hash) continue; // The template didn't change it, or the site already has it.
    if (was === undefined) {
      if (repo === undefined) plan.add.push(path);
      else plan.skipped.push({ path, reason: "already in the site" });
    } else if (repo === was) plan.update.push(path);
    else plan.skipped.push({ path, reason: repo === undefined ? "deleted in the site" : "edited in the site" });
  }
  for (const [path, was] of Object.entries(manifest.files)) {
    if (isSiteOwned(path) || path === COMMENTS || newFiles.has(path)) continue;
    const repo = repoFiles.get(path);
    if (repo === was) plan.remove.push(path);
    else if (repo !== undefined) plan.skipped.push({ path, reason: "removed from the template, edited in the site" });
  }
  return plan;
};
