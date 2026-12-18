import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { isPlan, setPlan } from "@/lib/plans";
import { findManagedWorkspace } from "@/lib/workspaces";

/** Owner only: { plan } switches the workspace's plan (no payment yet). */
export const POST: APIRoute = ({ locals, params, request }) =>
  json(async () => {
    const workspace = findManagedWorkspace(locals.user!.id, params.workspace);
    if (!workspace?.owner) throw new HttpError("Only the owner can change the plan.", 403);
    const { plan } = await request.json().catch(() => ({}));
    if (!isPlan(plan)) throw new HttpError("Unknown plan.", 400);
    setPlan(workspace.id, plan);
    return { plan };
  });
