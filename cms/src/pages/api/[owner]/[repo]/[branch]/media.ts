import type { APIRoute } from "astro";
import { commitMessage, json, safeRelativePath } from "@/lib/api";
import { commitFiles, HttpError, saveFile, type Change } from "@/lib/github";
import { extensionOf } from "@/lib/detect";
import { basename, deleteMeta, dirname, freePath, mediaFolders, mediaLibrary, META_FIELDS, moveMeta, rewriteReferences, saveMeta, type Meta } from "@/lib/media";
import { reviewMode } from "@/lib/review";
import { loadSite, requireEditor, type Site } from "@/lib/site";

/**
 * Review before publishing: new uploads are not live until an entry links them, but
 * replacing, moving or deleting changes the live site, so only reviewers may do it.
 */
const requireLiveChange = (site: Site) => {
  if (reviewMode(site) && !site.canReview) throw new HttpError("This site reviews changes before publishing: ask a reviewer to replace, move or delete media.", 403);
};

const MAX_BYTES = 20 * 1024 * 1024; // GitHub contents API limit is ~100MB; keep uploads small.

const mediaRoot = (site: Site, name: unknown) => {
  const media = site.schema.media.find((m) => m.name === name);
  if (!media) throw new HttpError("Media folder not found.", 404);
  return media;
};

/** An existing file inside the media folder. */
const mediaPath = (site: Site, input: string, path: unknown) => {
  if (typeof path !== "string" || !path.startsWith(`${input}/`)) throw new HttpError("Invalid path.", 400);
  safeRelativePath(path.slice(input.length + 1));
  if (!site.sha(path)) throw new HttpError("File not found.", 404);
  return path;
};

/** "" is the media root; otherwise a folder name made of safe segments. */
const folderName = (value: unknown) => {
  if (value == null || value === "") return "";
  if (typeof value !== "string") throw new HttpError("Invalid folder.", 400);
  return safeRelativePath(value.trim().replace(/[^\w/-]+/g, "-"));
};

const fileName = (name: string) => safeRelativePath(name.replace(/[^\w.-]+/g, "-").replace(/^\.+/, "") || "file");

const repo = (site: Site) => ({ owner: site.owner, repo: site.repo, branch: site.branch, author: site.author });

/** Moves a file (new content optional) and updates every reference, in one commit. */
const relocate = async (site: Site, media: ReturnType<typeof mediaRoot>, from: string, to: string, content: string | undefined, message: string) => {
  const changes: Change[] = [
    content ? { path: to, content } : { path: to, sha: site.sha(from) },
    { path: from, delete: true },
    ...(await rewriteReferences(site, media, from, to)),
  ];
  await commitFiles(site.octokit, { ...repo(site), message, changes });
  moveMeta(site.owner, site.repo, from, to);
};

/** The library: files with size, date, usage and details. */
export const GET: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    return mediaLibrary(site, mediaRoot(site, ctx.url.searchParams.get("media")));
  });

/**
 * Multipart `media`, `file`, and either `folder` (upload; taken names get a suffix)
 * or `path` (replace that file; a new extension renames it and its references).
 */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const form = await ctx.request.formData();
    const media = mediaRoot(site, form.get("media"));
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError("Missing file.", 400);
    if (file.size > MAX_BYTES) throw new HttpError("File is larger than 20 MB.", 413);
    const name = fileName(file.name);
    if (media.maxSizeMb && file.size > media.maxSizeMb * 1024 * 1024) throw new HttpError(`File is larger than ${media.maxSizeMb} MB.`, 413);
    if (media.types?.length && !media.types.includes(extensionOf(name))) throw new HttpError(`Allowed file types: ${media.types.join(", ")}.`, 415);
    const content = Buffer.from(await file.arrayBuffer()).toString("base64");

    const replacing = form.get("path");
    if (replacing) {
      requireLiveChange(site);
      const from = mediaPath(site, media.input, replacing);
      const ext = extensionOf(name);
      const to = ext && ext !== extensionOf(from) ? freePath(site.sha, dirname(from), basename(from).replace(/\.[^.]+$/, "") + `.${ext}`) : from;
      if (to === from) {
        await saveFile(site.octokit, { ...repo(site), path: from, content, base64: true, sha: site.sha(from), message: commitMessage("Update", from) });
      } else {
        await relocate(site, media, from, to, content, `Convert ${from} to ${ext} (via WuppyCMS)`);
      }
      return { path: to };
    }

    const folder = folderName(form.get("folder"));
    const path = freePath(site.sha, folder ? `${media.input}/${folder}` : media.input, name);
    await saveFile(site.octokit, { ...repo(site), path, content, base64: true, message: commitMessage("Upload", path) });
    return { path };
  });

/** Details: { media, path, title, alt, caption, credit, folder }. A new folder moves the file. */
export const PATCH: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    const media = mediaRoot(site, body.media);
    const path = mediaPath(site, media.input, body.path);
    const meta = Object.fromEntries(META_FIELDS.map((k) => [k, typeof body[k] === "string" ? body[k].slice(0, 2000) : ""])) as Meta;
    saveMeta(site.owner, site.repo, path, meta);

    if (body.folder === undefined) return { path };
    requireLiveChange(site);
    const folder = folderName(body.folder);
    if (folder && !mediaFolders(site, media).includes(folder)) throw new HttpError(`Folder "${folder}" not found.`, 404);
    const dir = folder ? `${media.input}/${folder}` : media.input;
    if (dir === dirname(path)) return { path };
    const to = freePath(site.sha, dir, basename(path));
    await relocate(site, media, path, to, undefined, `Move ${path} to ${to} (via WuppyCMS)`);
    return { path: to };
  });

/** New folder: { media, folder }. Git has no empty folders, so it holds a .gitkeep. */
export const PUT: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    const media = mediaRoot(site, body.media);
    const folder = folderName(body.folder);
    if (!folder) throw new HttpError("Folder name is required.", 400);
    if (mediaFolders(site, media).includes(folder)) throw new HttpError(`"${folder}" already exists.`, 409);
    const path = `${media.input}/${folder}/.gitkeep`;
    await saveFile(site.octokit, { ...repo(site), path, content: "", message: commitMessage("Create", `${media.input}/${folder}`) });
    return { folder };
  });

/** Delete: { media, paths } in one commit. */
export const DELETE: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    requireLiveChange(site);
    const media = mediaRoot(site, body.media);
    if (!Array.isArray(body.paths) || !body.paths.length || body.paths.length > 500) throw new HttpError("Pick 1 to 500 files.", 400);
    const paths = [...new Set(body.paths.map((p: unknown) => mediaPath(site, media.input, p)))] as string[];
    const message = paths.length === 1 ? commitMessage("Delete", paths[0]) : `Delete ${paths.length} media files (via WuppyCMS)`;
    await commitFiles(site.octokit, { ...repo(site), message, changes: paths.map((path) => ({ path, delete: true })) });
    deleteMeta(site.owner, site.repo, paths);
    return { paths };
  });
