import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { addIntegration, InvalidIntegration, parseIntegration, removeIntegration } from "@/lib/integrations";
import { findManagedWorkspace } from "@/lib/workspaces";

const managed = (userId: string, id: string | undefined) => {
  const workspace = findManagedWorkspace(userId, id);
  if (!workspace) throw new HttpError("You can't manage this workspace.", 403);
  return workspace;
};

/** Add: provider, name, key, accountId (R2), accessKeyId, secretAccessKey, region (S3), endpoint. */
export const POST: APIRoute = ({ locals, params, request }) =>
  json(async () => {
    const workspace = managed(locals.user!.id, params.workspace);
    let input;
    try {
      input = parseIntegration(await request.json().catch(() => ({})));
    } catch (e) {
      if (e instanceof InvalidIntegration) throw new HttpError(e.message, 400);
      throw e;
    }
    if (!addIntegration(workspace.id, input)) throw new HttpError(`The key "${input.key}" is already used in this workspace.`, 409);
    return { key: input.key };
  });

/** Delete: { key }. */
export const DELETE: APIRoute = ({ locals, params, request }) =>
  json(async () => {
    const workspace = managed(locals.user!.id, params.workspace);
    const { key } = await request.json().catch(() => ({}));
    if (!removeIntegration(workspace.id, String(key))) throw new HttpError("Integration not found.", 404);
    return { key };
  });
