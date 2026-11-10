import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { auth, CLOUDFLARE_DEPLOY_SCOPE } from "@/lib/auth";
import { deployToWorkers, workerName } from "@/lib/cloudflare";
import { db } from "@/lib/db";
import { buildSite, devPreviewEnabled } from "@/lib/devserver";
import { HttpError } from "@/lib/github";
import { upgradeMessage } from "@/lib/plans";
import { loadSite, requireEditor } from "@/lib/site";

type Deploy = { step: string; progress: number; running: boolean; url?: string; error?: string };
// shortcut: deploy state lives in memory, so a CMS restart forgets the last result (and stops a running build).
const deploys: Map<string, Deploy> = ((globalThis as any).__gitupcmsDeploys ??= new Map());

/** The user's Cloudflare access token (refreshed when it expired), or null when Cloudflare is not connected. */
const cloudflareToken = async (userId: string) => {
  const account = db.prepare("SELECT id, scope FROM account WHERE userId = ? AND providerId = 'cloudflare'").get(userId) as { id: string; scope: string | null } | undefined;
  // Connected before the deploy scope was asked for: connect again.
  if (!account?.scope?.split(",").includes(CLOUDFLARE_DEPLOY_SCOPE)) return null;
  return auth.api.getAccessToken({ body: { accountId: account.id, userId } }).then(
    (t) => t.accessToken ?? null,
    () => null,
  );
};

/** The last deploy of this branch: what it is doing, its address, or why it failed. */
export const GET: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    return deploys.get(`${site.owner}/${site.repo}/${site.branch}`) ?? null;
  });

/** Builds the branch and deploys it to the user's Cloudflare Workers; `{ connect: true }` when Cloudflare must be connected first. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    if (!site.plan.publish) throw new HttpError(upgradeMessage("Deploying", "solo"), 402);
    if (!process.env.CLOUDFLARE_CLIENT_ID || !devPreviewEnabled()) throw new HttpError("Deploying to Cloudflare is not set up on this server.", 400);
    const token = await cloudflareToken(ctx.locals.user!.id);
    if (!token) return { connect: true };
    const key = `${site.owner}/${site.repo}/${site.branch}`;
    if (deploys.get(key)?.running) return deploys.get(key);
    // One build at a time: a build takes a CPU and a gigabyte of memory.
    if ([...deploys.values()].some((d) => d.running)) throw new HttpError("Another site is being deployed. Try again in a minute.", 409);
    const d: Deploy = { step: "Starting", progress: 0, running: true };
    deploys.set(key, d);
    (async () => {
      const dist = await buildSite(site, d);
      d.progress = 92;
      d.url = await deployToWorkers(token, dist, workerName(site.repo), (step) => (d.step = step));
      d.step = "Deployed";
      d.progress = 100;
    })()
      .catch((e) => (d.error = String(e.stderr || e.message).trim().slice(-1500)))
      .finally(() => (d.running = false));
    return d;
  });
