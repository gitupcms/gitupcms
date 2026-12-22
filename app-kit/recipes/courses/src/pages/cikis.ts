import type { APIRoute } from "astro";
import { auth } from "@/server/kit/auth";
export const prerender = false;
export const POST: APIRoute = async ({ request, url }) => {
  const { headers } = await auth(url.origin).api.signOut({ headers: request.headers, returnHeaders: true });
  const out = new Headers({ location: "/" });
  headers.getSetCookie().forEach((c) => out.append("set-cookie", c));
  return new Response(null, { status: 303, headers: out });
};
