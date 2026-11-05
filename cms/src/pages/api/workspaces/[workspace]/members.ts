import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { findManagedWorkspace, removeMember } from "@/lib/workspaces";

/** Remove a member: { userId }. */
export const DELETE: APIRoute = ({ locals, params, request }) =>
  json(async () => {
    const workspace = findManagedWorkspace(locals.user!.id, params.workspace);
    if (!workspace) throw new HttpError("You can't manage this workspace.", 403);
    const { userId } = await request.json().catch(() => ({}));
    if (!removeMember(workspace.id, String(userId))) throw new HttpError("Member not found.", 404);
    return { userId };
  });
