import { betterAuth, type BetterAuthOptions } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { emailOTP } from "better-auth/plugins/email-otp";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { db } from "./db";
import { sendEmail } from "./email";
import { canReceiveCode } from "./workspaces";

/** Uploading Worker assets needs Workers Admin: Workers Edit gets "No access" on the upload session. */
export const CLOUDFLARE_DEPLOY_SCOPE = "workers-scripts.admin";
/** Workers Builds API (connecting a Worker to git) needs Workers CI: Edit; Cloudflare's OAuth scope name for Edit is "workers-ci.write" (Read is workers-ci.read). */
export const CLOUDFLARE_CI_SCOPE = "workers-ci.write";
/** Reading Workers Builds status and logs needs the read scope too. */
export const CLOUDFLARE_CI_READ_SCOPE = "workers-ci.read";

const env = (name: string) => process.env[name] ?? import.meta.env[name];

const options = {
  baseURL: env("BETTER_AUTH_URL") || "http://localhost:4321",
  secret: env("BETTER_AUTH_SECRET"),
  database: db,
  user: {
    additionalFields: {
      githubUsername: { type: "string", required: false, input: false },
    },
  },
  socialProviders: {
    github: {
      clientId: env("GITHUB_CLIENT_ID") as string,
      clientSecret: env("GITHUB_CLIENT_SECRET") as string,
      // `repo` to read and commit, `read:org` to list orgs, `workflow` so templates can include .github/workflows.
      scope: ["repo", "user:email", "read:org", "workflow"],
      mapProfileToUser: (profile) => ({
        name: profile.name ?? profile.login,
        image: profile.avatar_url ?? null,
        githubUsername: profile.login,
      }),
    },
  },
  account: {
    // Connecting Cloudflare (to deploy) links that login to the signed-in user, whatever email it has.
    accountLinking: { trustedProviders: ["cloudflare"], allowDifferentEmails: true },
  },
  plugins: [
    // Cloudflare OAuth client (Manage account > OAuth clients), redirect URL <BETTER_AUTH_URL>/api/auth/callback/cloudflare.
    ...(env("CLOUDFLARE_CLIENT_ID")
      ? [
          genericOAuth({
            config: [
              {
                providerId: "cloudflare",
                clientId: env("CLOUDFLARE_CLIENT_ID") as string,
                clientSecret: env("CLOUDFLARE_CLIENT_SECRET") as string,
                authorizationUrl: "https://dash.cloudflare.com/oauth2/auth",
                tokenUrl: "https://dash.cloudflare.com/oauth2/token",
                // offline_access: a refresh token, so a deploy works after the 1-hour access token expires.
                scopes: ["offline_access", "user-details.read", "account-settings.read", CLOUDFLARE_DEPLOY_SCOPE, CLOUDFLARE_CI_SCOPE, CLOUDFLARE_CI_READ_SCOPE],
                // The API's /user (user-details.read), not OIDC userinfo: the client has no openid scope.
                getUserInfo: async (tokens) => {
                  const res = await fetch("https://api.cloudflare.com/client/v4/user", { headers: { authorization: `Bearer ${tokens.accessToken}` } });
                  const user = res.ok ? ((await res.json()).result as { id: string; email: string } | null) : null;
                  return user && { id: user.id, email: user.email, emailVerified: true };
                },
                authentication: "basic",
                pkce: true,
                // Only for deploying: never creates a Gitupcms user.
                disableSignUp: true,
              },
            ],
          }),
        ]
      : []),
    emailOTP({
      otpLength: 6,
      expiresIn: 600,
      allowedAttempts: 5,
      // Only members, or people who opened a valid invite link (cookie set by /invite/[token]),
      // get a code, so the email form is not an open sign-up.
      sendVerificationOTP: async ({ email, otp, type }, ctx) => {
        const invite = ctx?.request?.headers.get("cookie")?.match(/(?:^|;\s*)gitupcms_invite=([\w-]+)/)?.[1] ?? null;
        if (type !== "sign-in" || !canReceiveCode(email, invite)) return;
        await sendEmail({
          to: email,
          subject: `Your Gitupcms sign-in code: ${otp}`,
          text: `Your sign-in code is ${otp}\n\nIt expires in 10 minutes. If you did not ask for it, ignore this email.`,
        });
      },
    }),
  ],
} satisfies BetterAuthOptions;

// Creates/updates the auth tables in SQLite on boot, before Better Auth checks the schema.
await (await getMigrations(options)).runMigrations();

export const auth = betterAuth(options);

export const getGithubToken = (userId: string) =>
  (db.prepare("SELECT accessToken FROM account WHERE userId = ? AND providerId = 'github'").get(userId) as
    | { accessToken: string | null }
    | undefined)?.accessToken ?? null;

const refreshing = new Map<string, Promise<unknown>>();

/**
 * GitHub OAuth apps with expiring user tokens (8 h): refreshes the tokens of these users (the signed-in user and the
 * workspace owners whose token they use) that expire within a minute. Better Auth stores the new pair.
 */
export const refreshGithubTokens = async (userIds: string[]) => {
  const soon = new Date(Date.now() + 60_000).toISOString();
  const due = userIds.flatMap((userId) => {
    const row = db.prepare("SELECT id, accessTokenExpiresAt AS at FROM account WHERE userId = ? AND providerId = 'github' AND refreshToken IS NOT NULL").get(userId) as { id: string; at: string | null } | undefined;
    return row?.at && new Date(row.at).toISOString() < soon ? [{ userId, accountId: row.id }] : [];
  });
  // One refresh per account at a time: GitHub refresh tokens work once.
  await Promise.all(
    due.map((body) => {
      if (!refreshing.has(body.accountId))
        refreshing.set(
          body.accountId,
          auth.api
            .getAccessToken({ body })
            .catch((e) => console.error("[auth] GitHub token refresh failed:", e?.message ?? e))
            .finally(() => refreshing.delete(body.accountId)),
        );
      return refreshing.get(body.accountId);
    }),
  );
};
