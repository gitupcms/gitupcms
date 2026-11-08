import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { planOf, upgradeMessage } from "@/lib/plans";
import { createInvite, findManagedWorkspace, isRole, listSites, revokeInvite } from "@/lib/workspaces";

const managed = (userId: string, id: string | undefined) => {
  const workspace = findManagedWorkspace(userId, id);
  if (!workspace) throw new HttpError("You can't manage this workspace.", 403);
  return workspace;
};

/** Create an invite link: { role, sites: string[] | null, days }. */
export const POST: APIRoute = ({ locals, params, request }) =>
  json(async () => {
    const workspace = managed(locals.user!.id, params.workspace);
    const body = await request.json().catch(() => ({}));
    if (planOf(workspace.id).people <= 1) throw new HttpError(upgradeMessage("Inviting people", "team"), 402);
    if (!isRole(body.role)) throw new HttpError("Pick a role.", 400);
    const days = Number(body.days);
    if (!Number.isInteger(days) || days < 1 || days > 30) throw new HttpError("Expiry must be 1 to 30 days.", 400);
    let sites: string[] | null = null;
    if (body.sites !== null) {
      const known = new Map(listSites(workspace.id).map((s) => [`${s.owner}/${s.repo}`.toLowerCase(), `${s.owner}/${s.repo}`]));
      if (!Array.isArray(body.sites) || !body.sites.length) throw new HttpError("Pick at least one site.", 400);
      sites = body.sites.map((s: unknown) => {
        const site = known.get(String(s).toLowerCase());
        if (!site) throw new HttpError(`"${s}" is not a website of this workspace.`, 400);
        return site;
      });
    }
    return { token: createInvite(workspace.id, locals.user!.id, body.role, sites, days) };
  });

/** Revoke: { token }. */
export const DELETE: APIRoute = ({ locals, params, request }) =>
  json(async () => {
    const workspace = managed(locals.user!.id, params.workspace);
    const { token } = await request.json().catch(() => ({}));
    if (!revokeInvite(workspace.id, String(token))) throw new HttpError("Invite link not found.", 404);
    return { token };
  });
