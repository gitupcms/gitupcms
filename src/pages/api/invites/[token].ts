import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { acceptInvite, getInvite } from "@/lib/workspaces";

/** Accept an invite link as the signed-in user. */
export const POST: APIRoute = ({ locals, params, cookies }) =>
  json(async () => {
    const invite = getInvite(params.token!);
    if (!invite) throw new HttpError("This invite link is invalid or has expired.", 404);
    if (invite.workspaceId === locals.user!.id) throw new HttpError("This is your own workspace.", 400);
    acceptInvite(invite, locals.user!.id);
    cookies.delete("gitupcms_invite", { path: "/" });
    return { workspaceId: invite.workspaceId };
  });
