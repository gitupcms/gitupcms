import { auth, CLOUDFLARE_CI_READ_SCOPE, CLOUDFLARE_CI_SCOPE, CLOUDFLARE_DEPLOY_SCOPE } from "./auth";
import { hasScopes } from "./cloudflare";
import { db } from "./db";

/**
 * What an app needs on top: a database (D1) and private files (R2). Asked for only when a site has an app, so everyone else's
 * connection stays as small as it is. The OAuth client on Cloudflare has to allow them too.
 */
export const CLOUDFLARE_APP_SCOPES = (process.env.CLOUDFLARE_APP_SCOPES || "d1.write,workers-r2-storage.write").split(",").map((s) => s.trim());

/** The user's Cloudflare access token (refreshed when it expired), or null when Cloudflare is not connected with these scopes. */
export const cloudflareToken = async (userId: string, extra: string[] = []) => {
  const account = db.prepare("SELECT id, scope FROM account WHERE userId = ? AND providerId = 'cloudflare'").get(userId) as { id: string; scope: string | null } | undefined;
  // Connected before a scope (deploy or Workers CI) was asked for: connect again.
  if (!account || !hasScopes(account.scope, [CLOUDFLARE_DEPLOY_SCOPE, CLOUDFLARE_CI_SCOPE, CLOUDFLARE_CI_READ_SCOPE, ...extra])) return null;
  return auth.api.getAccessToken({ body: { accountId: account.id, userId } }).then(
    (t) => t.accessToken ?? null,
    () => null,
  );
};
