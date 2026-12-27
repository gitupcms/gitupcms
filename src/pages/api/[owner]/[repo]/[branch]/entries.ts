import type { APIRoute } from "astro";
import { commitMessage, json, safeRelativePath } from "@/lib/api";
import { extensionOf, formatFor, matchesPattern, writeDataEntries, type Collection } from "@/lib/detect";
import { commitFiles, deleteFile, HttpError, readBlob, saveFile, type Change } from "@/lib/github";
import { imageProblem } from "@/lib/staged";
import { blobHash } from "@/lib/templateupdate";
import { ensureBranch, ensurePull, readOnBranch, reviewBranch, reviewMode } from "@/lib/review";
import { parse, stringify } from "@/lib/serialization";
import { autoAddEntry } from "@/lib/manage";
import { loadSite, requireEditor, type Site } from "@/lib/site";
import { entryGone, entrySaved } from "@/lib/tasks";

/**
 * Where an entry's change goes: the site branch, or (Review before publishing)
 * the entry's review branch. `current` is the file there, if any.
 */
const target = async (site: Site, collection: Collection, slug: string) => {
  const path = `${collection.path}/${slug}`;
  if (!reviewMode(site)) {
    const sha = site.sha(path);
    return { path, branch: site.branch, review: false, current: sha ? { sha, text: () => readBlob(site.octokit, site.owner, site.repo, { path, sha, type: "blob" }) } : null };
  }
  const branch = reviewBranch(collection.name, slug);
  await ensureBranch(site, branch);
  const file = await readOnBranch(site, branch, path);
  return { path, branch, review: true, current: file && { sha: file.sha, text: async () => file.text } };
};

const write = async (site: Site, t: Awaited<ReturnType<typeof target>>, content: string, message: string, sha?: string, images: Change[] = []) => {
  const repo = { owner: site.owner, repo: site.repo, branch: t.branch, message, author: site.author };
  const result = images.length
    ? (await commitFiles(site.octokit, { ...repo, changes: [{ path: t.path, content: Buffer.from(content, "utf8").toString("base64") }, ...images] }), { sha: blobHash(content) })
    : await saveFile(site.octokit, { owner: site.owner, repo: site.repo, branch: t.branch, path: t.path, content, sha, message, author: site.author });
  const review = t.review ? await ensurePull(site, t.branch, message.replace(/ \(via Gitupcms\)$/, "")) : null;
  return { sha: result.sha, review: review && { number: review.number, url: review.html_url } };
};

/** Create or update an entry: { collection, slug, sha?, data, images?, task? }. `task`: the content task a new entry was written for. `images`: uploads staged by the body editor, in the same commit. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    const collection = site.getCollection(body.collection);
    const slug = safeRelativePath(body.slug);
    if (!matchesPattern(collection.pattern, slug)) throw new HttpError(`"${slug}" does not match this collection (${[collection.pattern].flat().join(", ")}).`, 400);
    if (!body.data || typeof body.data !== "object") throw new HttpError("Missing data.", 400);

    const t = await target(site, collection, slug);
    if (!body.sha && t.current) throw new HttpError(`"${slug}" already exists.`, 409);

    let data = body.data;
    if (collection.data) {
      // Site data: the form is one part of the file; the rest of the file stays.
      if (!body.sha || !t.current) throw new HttpError("Site data files are edited, not created here.", 400);
      if (t.current.sha !== body.sha) throw new HttpError("The file changed on GitHub since you opened it. Reload and try again.", 409);
      data = writeDataEntries(collection, parse((await t.current.text()) ?? "", collection.format), body.data);
    }
    // One commit for the entry and its images skips GitHub's own check of the file's sha.
    const folder = site.schema.media[0]?.input ?? "public/images";
    const images: Change[] = (Array.isArray(body.images) ? body.images.slice(0, 50) : []).map((i: any) => {
      const path = String(i?.path ?? "");
      if (imageProblem({ path, blob: i?.blob }, folder, () => false)) throw new HttpError(ctx.locals.t("visual.err.imageFolder", { path, folder }), 400);
      return { path, sha: i.blob };
    });
    if (images.length && body.sha && t.current?.sha !== body.sha) throw new HttpError("The file changed on GitHub since you opened it. Reload and try again.", 409);
    for (const { path, sha } of images) if (site.sha(path) && site.sha(path) !== sha) throw new HttpError(ctx.locals.t("visual.err.imageFolder", { path, folder }), 409);
    const content = stringify(data, formatFor(extensionOf(slug)));
    const result = await write(site, t, content, commitMessage(body.sha ? "Update" : "Create", t.path), body.sha || undefined, images);
    entrySaved(site.owner, site.repo, collection.name, slug, { draft: data.draft === true, review: t.review }, body.sha ? undefined : Number(body.task) || undefined);
    // The entry is saved either way; a menu that can't take it is only logged.
    const menus = body.sha || t.review ? [] : await autoAddEntry(site, collection, slug, data).catch((e) => (console.error("Auto add to menus:", e), []));
    return { path: t.path, slug, ...result, menus };
  });

/** Delete an entry: { collection, slug, sha }. */
export const DELETE: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    const collection = site.getCollection(body.collection);
    if (collection.data) throw new HttpError("Site data files can't be deleted here.", 400);
    if (!body.sha) throw new HttpError("Missing sha.", 400);
    const t = await target(site, collection, safeRelativePath(body.slug));
    const message = commitMessage("Delete", t.path);
    await deleteFile(site.octokit, { owner: site.owner, repo: site.repo, branch: t.branch, path: t.path, sha: body.sha, message, author: site.author });
    // In review mode it is still on the site until the review is published.
    if (!t.review) entryGone(site.owner, site.repo, collection.name, String(body.slug));
    const review = t.review ? await ensurePull(site, t.branch, message.replace(/ \(via Gitupcms\)$/, "")) : null;
    return { path: t.path, review: review && { number: review.number, url: review.html_url } };
  });

/** Publish or unpublish: { collection, slug, sha, draft }. Only the `draft` field changes. */
export const PATCH: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    const collection = site.getCollection(body.collection);
    if (!collection.fields.some((f) => f.name === "draft" && f.type === "boolean")) throw new HttpError("This collection has no draft field.", 400);
    const t = await target(site, collection, safeRelativePath(body.slug));
    if (!t.current || t.current.sha !== body.sha) throw new HttpError("The file changed on GitHub since you opened it. Reload and try again.", 409);
    const format = formatFor(extensionOf(t.path));
    const content = stringify({ ...parse((await t.current.text()) ?? "", format), draft: Boolean(body.draft) }, format);
    const result = await write(site, t, content, `${body.draft ? "Unpublish" : "Publish"} ${t.path} (via Gitupcms)`, t.current.sha);
    entrySaved(site.owner, site.repo, collection.name, String(body.slug), { draft: Boolean(body.draft), review: t.review });
    return result;
  });
