import { defineMiddleware } from "astro:middleware";
import { auth, refreshGithubTokens } from "@/lib/auth";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/github";
// Gitupcms Marketing's scheduled site checks run in the server process.
import "@/lib/seo/schedule";
import { langFromCookie, translator } from "@/lib/i18n";
import { livePreviewEnabled, startPreviewProxy } from "@/lib/previewproxy";
import { editCorsHeaders, renewReturn, verifyEditToken } from "@/lib/edittoken";

startPreviewProxy();

const SESSION_COOKIE = /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/g;
/**
 * A preview page (another subdomain of ours) can set a cookie for the parent domain with the CMS session's name.
 * Two session cookies mean one was set that way: drop the parent-domain copy (on every path this request matched).
 */
const tossedSession = (url: URL, cookies: string) => {
  if (!livePreviewEnabled() || (cookies.match(SESSION_COOKIE) ?? []).length < 2) return null;
  const parent = url.hostname.split(".").slice(1).join(".");
  const paths = ["/", ...url.pathname.split("/").filter(Boolean).map((_, i, all) => `/${all.slice(0, i + 1).join("/")}`)];
  const headers = new Headers({ Location: url.pathname + url.search, "Cache-Control": "no-store" });
  for (const name of ["__Secure-better-auth.session_token", "better-auth.session_token"])
    for (const path of paths.flatMap((p) => (p === "/" ? [p] : [p, `${p}/`])))
      headers.append("Set-Cookie", `${name}=; Domain=${parent}; Path=${path}; Max-Age=0; Secure; SameSite=Lax`);
  return new Response(null, { status: 303, headers });
};

// Comments: the embed API, commenter sign-in popup and unsubscribe links are for site visitors, not CMS users.
const PUBLIC = ["/sign-in", "/api/auth/", "/api/comments/", "/comments/", "/edit-bar.js"];
// Signed-out visitors may see these; the page decides what to show.
const OPTIONAL = ["/invite/"];

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  context.locals.lang = langFromCookie(context.request.headers.get("cookie"));
  context.locals.t = translator(context.locals.lang);
  context.locals.editToken = null;
  if (pathname.startsWith("/_") || PUBLIC.some((p) => pathname.startsWith(p))) return next();

  // Edit token path: the live site calls the visual edit API with a Bearer token instead of the session cookie.
  const editMatch = /^\/api\/([^/]+)\/([^/]+)\/([^/]+)\/visual\/edit\/?$/.exec(pathname);
  if (editMatch) {
    const parts = editMatch.slice(1, 4).flatMap((p) => {
      try {
        return [decodeURIComponent(p)];
      } catch {
        return [];
      }
    });
    if (parts.length === 3) {
      const [owner, repo, branch] = parts;
      const origin = context.request.headers.get("origin") ?? "";
      if (context.request.method === "OPTIONS") {
        // A preflight has no token, so any origin may ask; the POST itself still needs a token signed for that origin,
        // and no cookies are allowed. Keeps open edit bars working after a server restart.
        if (origin) return new Response(null, { status: 204, headers: editCorsHeaders(origin) });
        return Response.json({ error: "Origin not allowed." }, { status: 403 });
      }
      const authorization = context.request.headers.get("authorization");
      if (authorization?.startsWith("Bearer ")) {
        const payload = verifyEditToken(authorization.slice("Bearer ".length).trim());
        const originMatches = !!payload && origin === payload.origin;
        const cors = originMatches ? editCorsHeaders(payload!.origin) : {};
        if (!payload || !originMatches || payload.o !== owner || payload.r !== repo || payload.b !== branch)
          return Response.json({ error: "Invalid edit token." }, { status: 401, headers: cors });
        const row = db
          .prepare("SELECT id, name, email, emailVerified, image, createdAt, updatedAt, githubUsername FROM user WHERE id = ?")
          .get(payload.u) as
          | { id: string; name: string; email: string; emailVerified: number | boolean; image: string | null; createdAt: string; updatedAt: string; githubUsername: string | null }
          | undefined;
        if (!row) return Response.json({ error: "Not signed in." }, { status: 401, headers: editCorsHeaders(payload.origin) });
        context.locals.user = {
          ...row,
          emailVerified: Boolean(row.emailVerified),
          createdAt: new Date(row.createdAt),
          updatedAt: new Date(row.updatedAt),
        } satisfies NonNullable<App.Locals["user"]>;
        context.locals.session = null;
        context.locals.editToken = payload;
        const owners = (db.prepare("SELECT workspace_id AS id FROM member WHERE user_id = ?").all(payload.u) as { id: string }[]).map((m) => m.id);
        await refreshGithubTokens([payload.u, ...owners]);
        try {
          const res = await next();
          const headers = new Headers(res.headers);
          for (const [name, value] of Object.entries(editCorsHeaders(payload.origin))) headers.set(name, value);
          return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
        } catch (error: any) {
          const status = typeof error?.status === "number" ? error.status : 500;
          return Response.json({ error: error?.message || "Something went wrong." }, { status, headers: editCorsHeaders(payload.origin) });
        }
      }
    }
  }

  // The API is for the CMS's own pages: a site's code in a preview subdomain must not call it with the user's cookies.
  const from = context.request.headers.get("sec-fetch-site");
  if (pathname.startsWith("/api/") && from && from !== "same-origin" && from !== "none") return Response.json({ error: "Cross-site request refused." }, { status: 403 });
  const tossed = tossedSession(context.url, context.request.headers.get("cookie") ?? "");
  if (tossed) return tossed;

  const session = await auth.api.getSession({ headers: context.request.headers });
  context.locals.user = session?.user ?? null;
  context.locals.session = session?.session ?? null;

  if (!session && !OPTIONAL.some((p) => pathname.startsWith(p))) {
    if (pathname.startsWith("/api/")) return Response.json({ error: "Not signed in." }, { status: 401 });
    // A site renewing its edit session on its own must not land a visitor on our sign-in page.
    const back = /^\/[^/]+\/[^/]+\/[^/]+\/view\/?$/.test(pathname) ? renewReturn(context.url) : null;
    if (back) return context.redirect(back);
    return context.redirect(`/sign-in?redirect=${encodeURIComponent(pathname + context.url.search)}`);
  }
  if (session) {
    const owners = (db.prepare("SELECT workspace_id AS id FROM member WHERE user_id = ?").all(session.user.id) as { id: string }[]).map((m) => m.id);
    await refreshGithubTokens([session.user.id, ...owners]);
  }
  try {
    return await next();
  } catch (error: any) {
    // GitHub rejected the stored token (revoked or expired): signing in with GitHub again stores a new one.
    // shortcut: a workspace member on an owner's dead token loops back here, until the owner signs in again.
    if (error?.status === 401 && !(error instanceof HttpError) && !pathname.startsWith("/api/"))
      return context.redirect(`/sign-in?expired=1&redirect=${encodeURIComponent(pathname + context.url.search)}`);
    throw error;
  }
});
