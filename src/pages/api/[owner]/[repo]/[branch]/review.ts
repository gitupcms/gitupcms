import type { APIRoute } from "astro";
import { json, safeRelativePath } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { approve, checkReviewBranch, discard, listReviews, publish, reviewBranch, reviewState } from "@/lib/review";
import { loadSite, requireEditor, type Site } from "@/lib/site";

/** A review by `branch`, or an entry's review by `collection` + `slug`. */
const branchOf = (site: Site, input: { branch?: unknown; collection?: unknown; slug?: unknown }) =>
  input.branch ? checkReviewBranch(input.branch) : reviewBranch(site.getCollection(String(input.collection ?? "")).name, safeRelativePath(input.slug));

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
    return reviewState(site, branch);
  });
