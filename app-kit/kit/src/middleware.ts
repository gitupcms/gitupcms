/**
 * Gitupcms app kit. Do not edit: the publish check compares these files with the originals.
 *
 * Who may open which page is written in src/server/app.json and enforced here, before any page code runs:
 *   public  anyone
 *   user    signed in
 *   paid    signed in and has a paid order for "item" (e.g. "course:[course]", filled in from the address)
 *   owner   the site's owner, coming from the Gitupcms panel
 * A server page that is not listed answers 404.
 */
import { defineMiddleware } from "astro:middleware";
import app from "@/server/app.json";
import { userOf, type User } from "@/server/kit/auth";
import { env, hmac, same } from "@/server/kit/env";
import { hasPaid } from "@/server/kit/orders";

type Route = { path: string; access: "public" | "user" | "paid" | "owner"; item?: string; denied?: string };
const KIT: Route[] = [
  { path: "/api/auth/[...all]", access: "public" },
  { path: "/odeme/donus", access: "public" },
  { path: "/api/odeme/bildirim", access: "public" },
];
/** iyzico posts here from its own site; both only take a token and ask iyzico about it. */
const FROM_OUTSIDE = ["/odeme/donus", "/api/odeme/bildirim"];
const COOKIE = "gc_owner";
const HOURS_8 = 8 * 60 * 60;

const clean = (path: string) => path.replace(/\/+$/, "") || "/";
const signed = async (kind: "link" | "session", value: string | null | undefined) => {
  const [until, signature] = (value ?? "").split(".");
  return Boolean(env.OWNER_SECRET && signature && Number(until) > Date.now() / 1000 && same(signature, await hmac(env.OWNER_SECRET, `${kind}:${until}`)));
};

export const onRequest = defineMiddleware(async (context, next) => {
  if (context.isPrerendered) return next();
  const { request, url } = context;
  const pattern = clean(context.routePattern);
  if (pattern === "/404" || pattern === "/500" || pattern === "/_image") return next();
  const route = [...KIT, ...(app.routes as Route[])].find((r) => clean(r.path) === pattern);
  if (!route) return new Response("Not found", { status: 404 });

  if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && !FROM_OUTSIDE.includes(pattern) && request.headers.get("origin") !== url.origin)
    return new Response("Cross-site request blocked", { status: 403 });

  const locals = context.locals as { user?: User | null; owner?: boolean };
  if (route.access === "owner") {
    // The panel opens the page with a link that is valid for a minute; it becomes a cookie and leaves the address bar.
    if (await signed("link", url.searchParams.get("gitupcms_owner"))) {
      const until = Math.floor(Date.now() / 1000) + HOURS_8;
      url.searchParams.delete("gitupcms_owner");
      // Partitioned and SameSite=None: the page is shown in a frame of the panel, which is another site.
      const cookie = `${COOKIE}=${until}.${await hmac(env.OWNER_SECRET!, `session:${until}`)}; Path=/; Max-Age=${HOURS_8}; HttpOnly; Secure; SameSite=None; Partitioned`;
      return new Response(null, { status: 303, headers: { location: url.pathname + url.search, "set-cookie": cookie, "cache-control": "no-store" } });
    }
    if (!(await signed("session", context.cookies.get(COOKIE)?.value))) return new Response("Bu sayfa Gitupcms panelinden açılır.", { status: 403 });
    locals.owner = true;
  } else {
    const user = (locals.user = await userOf(request));
    const signIn = () => (request.method === "GET" ? context.redirect(`/giris/?sonra=${encodeURIComponent(url.pathname)}`, 303) : new Response("Sign in first", { status: 401 }));
    const fill = (text: string) => text.replace(/\[(\w+)\]/g, (_, name) => context.params[name] ?? "");
    if (route.access !== "public" && !user) return signIn();
    if (route.access === "paid" && (!route.item || !(await hasPaid(user!.id, fill(route.item)))))
      return request.method === "GET" && route.denied ? context.redirect(encodeURI(fill(route.denied)), 303) : new Response("Not bought", { status: 403 });
  }

  const response = await next();
  // Pages made for one visitor must never be kept by a cache.
  if (route.access !== "public" || locals.user) response.headers.set("cache-control", "private, no-store");
  if (route.access === "owner") response.headers.set("content-security-policy", `frame-ancestors 'self'${env.PANEL_URL ? ` ${env.PANEL_URL}` : ""}`);
  response.headers.set("x-content-type-options", "nosniff");
  return response;
});
