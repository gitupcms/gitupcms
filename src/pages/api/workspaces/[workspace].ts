import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { deleteWorkspace, findManagedWorkspace } from "@/lib/workspaces";

/** Owner only: removes members, invite links and the website list. */
export const DELETE: APIRoute = ({ locals, params }) =>
  json(async () => {
    const workspace = findManagedWorkspace(locals.user!.id, params.workspace);
    if (!workspace?.owner) throw new HttpError("Only the owner can delete this workspace.", 403);
    deleteWorkspace(workspace.id);
    return { id: workspace.id };
  });
