import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { auth, CLOUDFLARE_CI_READ_SCOPE, CLOUDFLARE_CI_SCOPE, CLOUDFLARE_DEPLOY_SCOPE } from "@/lib/auth";
import { connectGit, deployToWorkers, firstCloudflareAccount, hasScopes, workerBuildStatus, workerName } from "@/lib/cloudflare";
import { db } from "@/lib/db";
import { buildSite, devPreviewEnabled } from "@/lib/devserver";
import { HttpError } from "@/lib/github";
import { errorText, type Key } from "@/lib/i18n";
import { upgradeMessage } from "@/lib/plans";
import { loadSite, requireEditor } from "@/lib/site";
import { saveDeployResult } from "@/lib/visual";

type Deploy = { step: Key; vars?: Record<string, number>; progress: number; running: boolean; url?: string; error?: string; git?: { connected: boolean; reason?: "githubApp" | "token" | "other"; detail?: string } };
// shortcut: deploy state lives in memory, so a CMS restart forgets the last result (and stops a running build).
const deploys: Map<string, Deploy> = ((globalThis as any).__gitupcmsDeploys ??= new Map());

/** The user's Cloudflare access token (refreshed when it expired), or null when Cloudflare is not connected. */
const cloudflareToken = async (userId: string) => {
  const account = db.prepare("SELECT id, scope FROM account WHERE userId = ? AND providerId = 'cloudflare'").get(userId) as { id: string; scope: string | null } | undefined;
  // Connected before a scope (deploy or Workers CI) was asked for: connect again.
  if (!account || !hasScopes(account.scope, [CLOUDFLARE_DEPLOY_SCOPE, CLOUDFLARE_CI_SCOPE, CLOUDFLARE_CI_READ_SCOPE])) return null;
  return auth.api.getAccessToken({ body: { accountId: account.id, userId } }).then(
    (t) => t.accessToken ?? null,
    () => null,
  );
};

/** A deploy as the editor shows it: its step in the viewer's language. */
const shown = (d: Deploy | undefined, t: (key: Key, vars?: Record<string, number>) => string) => (d ? { ...d, step: t(d.step, d.vars) } : null);

/** The last deploy of this branch: what it is doing, its address, or why it failed. */
export const GET: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    if (ctx.url?.searchParams?.get("builds") === "1") return workerBuildStatus(site, await cloudflareToken(ctx.locals.user!.id));
    return shown(deploys.get(`${site.owner}/${site.repo}/${site.branch}`), site.t);
  });

/** Builds the branch and deploys it to the user's Cloudflare Workers; `{ connect: true }` when Cloudflare must be connected first. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    if (!site.plan.publish) throw new HttpError(upgradeMessage("Deploying", "solo"), 402);
    if (!process.env.CLOUDFLARE_CLIENT_ID || !devPreviewEnabled()) throw new HttpError(site.t("visual.err.deployOff"), 400);
    const token = await cloudflareToken(ctx.locals.user!.id);
    if (!token) return { connect: true };
    const key = `${site.owner}/${site.repo}/${site.branch}`;
    if (deploys.get(key)?.running) return shown(deploys.get(key), site.t);
    // One build at a time: a build takes a CPU and a gigabyte of memory.
    if ([...deploys.values()].some((d) => d.running)) throw new HttpError(site.t("visual.err.deployBusy"), 409);
    const d: Deploy = { step: "visual.step.starting", progress: 0, running: true };
    deploys.set(key, d);
    (async () => {
      const dist = await buildSite(site, d);
      d.progress = 92;
      d.url = await deployToWorkers(token, dist, workerName(site.repo), (step, vars) => ((d.step = step), (d.vars = vars)));
      saveDeployResult(site, d.url);
      d.step = "visual.step.deployed";
      d.vars = undefined;
      d.progress = 100;
      try {
        const accountId = await firstCloudflareAccount(token);
        const result = await connectGit(token, accountId, site, workerName(site.repo));
        d.git = result.ok
          ? { connected: true }
          : { connected: false, reason: result.reason ?? "other", ...(result.detail ? { detail: result.detail } : {}) };
      } catch (e: any) {
        d.git = { connected: false, reason: "other", detail: String(e?.message ?? e).slice(0, 1000) };
      }
    })()
      .catch((e) => (d.error = String(e.stderr || errorText(site.t, e)).trim().slice(-1500)))
      .finally(() => (d.running = false));
    return shown(d, site.t);
  });
