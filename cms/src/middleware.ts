import { defineMiddleware } from "astro:middleware";
import { auth } from "@/lib/auth";
import { HttpError } from "@/lib/github";
// WuppySEO's scheduled site checks run in the server process.
import "@/lib/seo/schedule";

// Comments: the embed API, commenter sign-in popup and unsubscribe links are for site visitors, not CMS users.
const PUBLIC = ["/sign-in", "/api/auth/", "/api/comments/", "/comments/"];
// Signed-out visitors may see these; the page decides what to show.
const OPTIONAL = ["/invite/"];

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  if (pathname.startsWith("/_") || PUBLIC.some((p) => pathname.startsWith(p))) return next();

  const session = await auth.api.getSession({ headers: context.request.headers });
  context.locals.user = session?.user ?? null;
  context.locals.session = session?.session ?? null;

  if (!session && !OPTIONAL.some((p) => pathname.startsWith(p))) {
    if (pathname.startsWith("/api/")) return Response.json({ error: "Not signed in." }, { status: 401 });
    return context.redirect(`/sign-in?redirect=${encodeURIComponent(pathname + context.url.search)}`);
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
