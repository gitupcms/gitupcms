import type { APIRoute } from "astro";
import { json, safeRelativePath } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { approve, checkReviewBranch, discard, listReviews, publish, readOnBranch, reviewBranch, reviewState } from "@/lib/review";
import { extensionOf, formatFor } from "@/lib/detect";
import { parse } from "@/lib/serialization";
import { loadSite, requireEditor, type Site } from "@/lib/site";
import { entryGone, entrySaved, listTasks } from "@/lib/tasks";

/** A review by `branch`, or an entry's review by `collection` + `slug`. */
const branchOf = (site: Site, input: { branch?: unknown; collection?: unknown; slug?: unknown }) =>
  input.branch ? checkReviewBranch(input.branch) : reviewBranch(site.getCollection(String(input.collection ?? "")).name, safeRelativePath(input.slug));

/** A review ended: the content tasks of its entry follow what the site has now. */
const moveTasks = async (site: Site, branch: string) => {
  const task = listTasks(site.owner, site.repo).find((x) => x.collection && x.slug && reviewBranch(x.collection, x.slug) === branch);
  const collection = task && site.schema.collections.find((c) => c.name === task.collection);
  if (!collection) return;
  const slug = task.slug!;
  const file = await readOnBranch(site, site.branch, `${collection.path}/${slug}`);
  if (!file) return entryGone(site.owner, site.repo, collection.name, slug);
  // The change is no longer in review, so a card waiting there moves on.
  entrySaved(site.owner, site.repo, collection.name, slug, { draft: parse(file.text, formatFor(extensionOf(slug))).draft === true, review: false, ended: true });
};

/** ?branch= or ?collection=&slug= -> that review, or null; neither -> every open review. */
export const GET: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    const q = Object.fromEntries(ctx.url.searchParams);
    if (!q.branch && !q.collection) return listReviews(site);
    return reviewState(site, branchOf(site, q));
  });

/** { action: "approve" | "publish" | "discard", branch } or { action, collection, slug }. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    const action = { approve, publish, discard }[body.action as "approve" | "publish" | "discard"];
    if (!action) throw new HttpError("Unknown action.", 400);
    const branch = branchOf(site, body);
    await action(site, branch);
    // The review itself is done either way.
    if (action !== approve) await moveTasks(site, branch).catch((e) => console.error("Content tasks after a review:", e));
    return reviewState(site, branch);
  });
