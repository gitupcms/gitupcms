import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { getGithubToken } from "@/lib/auth";
import { HttpError } from "@/lib/github";
import { citiesOf, statesOf } from "@/lib/places";

/** Places for the location pages step: ?country=TR → [{code, name}] states; ?country=TR&state=34 → [name] cities. */
export const GET: APIRoute = async ({ url, locals }) => {
  const res = await json(async () => {
    if (!locals.user || !getGithubToken(locals.user.id)) throw new HttpError("Not signed in.", 401);
    const country = url.searchParams.get("country") ?? "";
    const state = url.searchParams.get("state");
    const list = state === null ? await statesOf(country) : await citiesOf(country, state);
    if (!list) throw new HttpError(state === null ? "Unknown country." : "Unknown state for this country.", 400);
    return list;
  });
  if (res.ok) res.headers.set("Cache-Control", "private, max-age=86400");
  return res;
};
