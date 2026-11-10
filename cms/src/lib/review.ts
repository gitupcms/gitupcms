/**
 * "Review before publishing" (Configure site → Publishing): each entry's changes
 * go to its own branch with a pull request into the site branch. Reviewers approve
 * the latest version (approvals are kept per head commit); publishing merges the PR.
 */

import { db } from "./db.ts";
import { HttpError } from "./github.ts";
import type { Site } from "./site.ts";

db.exec(`CREATE TABLE IF NOT EXISTS review_approval (
  owner TEXT NOT NULL COLLATE NOCASE,
  repo TEXT NOT NULL COLLATE NOCASE,
  pr INTEGER NOT NULL,
  head_sha TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (owner, repo, pr, head_sha, user_id)
)`);

export const reviewMode = (site: Site) => site.config.publishing.mode === "review";

/** One branch per entry, so its edits pile up in one pull request. */
export const reviewBranch = (collection: string, slug: string) =>
  `wuppycms/${collection}/${slug.replace(/\.[^./]+$/, "").replace(/[^\w/-]+/g, "-").replace(/\/+/g, "/")}`;

const repoOf = (site: Site) => ({ owner: site.owner, repo: site.repo });

export const openPull = async (site: Site, branch: string) => {
  const { data } = await site.octokit.pulls.list({ ...repoOf(site), state: "open", head: `${site.owner}:${branch}`, base: site.branch });
  return data[0] ?? null;
};

/** Creates the review branch from the site branch when it doesn't exist yet. */
export const ensureBranch = async (site: Site, branch: string) => {
  try {
    await site.octokit.git.getRef({ ...repoOf(site), ref: `heads/${branch}` });
  } catch (e: any) {
    if (e.status !== 404) throw e;
    const { data: base } = await site.octokit.git.getRef({ ...repoOf(site), ref: `heads/${site.branch}` });
    await site.octokit.git.createRef({ ...repoOf(site), ref: `refs/heads/${branch}`, sha: base.object.sha });
  }
};

export const ensurePull = async (site: Site, branch: string, title: string) =>
  (await openPull(site, branch)) ??
  (await site.octokit.pulls.create({ ...repoOf(site), head: branch, base: site.branch, title: `${title} (via Gitupcms)`, body: "Waiting for review in Gitupcms." })).data;

/** A file on a branch, or null. */
export const readOnBranch = async (site: Site, branch: string, path: string) => {
  try {
    const { data } = await site.octokit.repos.getContent({ ...repoOf(site), path, ref: branch });
    if (Array.isArray(data) || data.type !== "file") return null;
    return { sha: data.sha, text: Buffer.from((data as { content: string }).content, "base64").toString("utf8") };
  } catch (e: any) {
    if (e.status === 404) return null;
    throw e;
  }
};

const approvalsOf = db.prepare("SELECT user_id AS userId, user_name AS name, at FROM review_approval WHERE owner = ? AND repo = ? AND pr = ? AND head_sha = ? ORDER BY at");
const addApproval = db.prepare("INSERT OR IGNORE INTO review_approval (owner, repo, pr, head_sha, user_id, user_name) VALUES (?, ?, ?, ?, ?, ?)");

/** Review branches come from the client on the Reviews page: only ours. */
export const checkReviewBranch = (branch: unknown) => {
  if (typeof branch !== "string" || !/^wuppycms\/[\w./-]{1,200}$/.test(branch) || branch.includes("..")) throw new HttpError("Invalid review branch.", 400);
  return branch;
};

type Pull = { number: number; title: string; html_url: string; updated_at: string; head: { ref: string; sha: string }; user: { login: string } | null };

/** Who approved the pull request's latest commit, and what this user may do with it. */
const stateOf = (site: Site, pr: Pull) => {
  const approvals = approvalsOf.all(site.owner, site.repo, pr.number, pr.head.sha) as { userId: string; name: string; at: string }[];
  const { requireApproval } = site.config.publishing;
  return {
    branch: pr.head.ref,
    number: pr.number,
    title: pr.title.replace(/ \(via (?:Gitupcms|WuppyCMS)\)$/, ""),
    url: pr.html_url,
    head: pr.head.sha,
    updated: pr.updated_at,
    author: pr.user?.login ?? null,
    approvals,
    requireApproval,
    canApprove: site.canReview && !approvals.some((a) => a.userId === site.user.id),
    // Owners and admins can publish without an approval.
    canPublish: site.canEdit && (!requireApproval || approvals.length > 0 || site.canAdmin),
    preview: null as string | null,
  };
};

/**
 * The preview deployment of a review: the URL template from Publishing settings
 * ({branch}: the branch as Cloudflare Pages / Vercel alias it, {number}: the PR),
 * else what the host reported to GitHub (deployments, then commit statuses).
 */
const previewOf = async (site: Site, pr: Pull) => {
  const template = site.config.publishing.preview;
  if (template) {
    const alias = pr.head.ref.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28).replace(/-+$/, "");
    return template.replaceAll("{branch}", alias).replaceAll("{number}", String(pr.number));
  }
  try {
    const { data: deployments } = await site.octokit.repos.listDeployments({ ...repoOf(site), sha: pr.head.sha, per_page: 5 });
    for (const d of deployments) {
      const { data: statuses } = await site.octokit.repos.listDeploymentStatuses({ ...repoOf(site), deployment_id: d.id, per_page: 5 });
      const ok = statuses.find((s) => s.state === "success" && (s.environment_url || s.target_url));
      if (ok) return ok.environment_url || ok.target_url;
    }
    const { data: combined } = await site.octokit.repos.getCombinedStatusForRef({ ...repoOf(site), ref: pr.head.sha });
    return combined.statuses.find((s) => s.state === "success" && s.target_url && /deploy|preview|pages|vercel|netlify/i.test(s.context))?.target_url ?? null;
  } catch {
    return null;
  }
};

/** A review (by branch): its pull request, approvals of the latest version, and preview. */
export const reviewState = async (site: Site, branch: string) => {
  const pr = await openPull(site, branch);
  if (!pr) return null;
  const state = stateOf(site, pr);
  state.preview = await previewOf(site, pr);
  return state;
};

/** Every open Gitupcms review into the site branch. shortcut: first 100 pull requests, page when sites have more. */
export const listReviews = async (site: Site) => {
  const { data } = await site.octokit.pulls.list({ ...repoOf(site), state: "open", base: site.branch, per_page: 100 });
  return data.filter((pr) => pr.head.ref.startsWith("wuppycms/") && pr.head.repo?.full_name.toLowerCase() === `${site.owner}/${site.repo}`.toLowerCase()).map((pr) => stateOf(site, pr));
};

export const approve = async (site: Site, branch: string) => {
  if (!site.canReview) throw new HttpError("Only reviewers, admins and owners can approve.", 403);
  const state = await reviewState(site, branch);
  if (!state) throw new HttpError("Nothing is waiting for review.", 404);
  addApproval.run(site.owner, site.repo, state.number, state.head, site.user.id, site.user.name || site.user.email);
};

export const publish = async (site: Site, branch: string) => {
  const state = await reviewState(site, branch);
  if (!state) throw new HttpError("Nothing is waiting for review.", 404);
  if (!state.canPublish) throw new HttpError("This change needs an approval of its latest version first.", 403);
  // sha: merge only the version that was approved, not a newer push.
  await site.octokit.pulls.merge({ ...repoOf(site), pull_number: state.number, sha: state.head, merge_method: "squash" });
  await site.octokit.git.deleteRef({ ...repoOf(site), ref: `heads/${state.branch}` }).catch(() => {});
};

export const discard = async (site: Site, branch: string) => {
  const state = await reviewState(site, branch);
  if (!state) throw new HttpError("Nothing is waiting for review.", 404);
  await site.octokit.pulls.update({ ...repoOf(site), pull_number: state.number, state: "closed" });
  await site.octokit.git.deleteRef({ ...repoOf(site), ref: `heads/${state.branch}` }).catch(() => {});
};

/** A change outside an entry (AI Editor, media) in review mode: a new branch with its own pull request. */
export const commitForReview = async (site: Site, kind: string, message: string, commit: (branch: string) => Promise<unknown>) => {
  const branch = `wuppycms/${kind}/${Date.now().toString(36)}`;
  await ensureBranch(site, branch);
  await commit(branch);
  const pr = await ensurePull(site, branch, message.replace(/ \(via (?:Gitupcms|WuppyCMS)\)$/, ""));
  return { number: pr.number, url: pr.html_url, branch };
};
