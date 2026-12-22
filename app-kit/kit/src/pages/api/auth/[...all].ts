/** Gitupcms app kit. Do not edit: the publish check compares these files with the originals. */
import type { APIRoute } from "astro";
import { auth } from "@/server/kit/auth";

export const prerender = false;
export const ALL: APIRoute = ({ request, url }) => auth(url.origin).handler(request);
