import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { startLinkSearch, startSearch } from "@/lib/maps";
import { planOf, upgradeMessage } from "@/lib/plans";

/** Starts a Google Maps search: { what, city: { label, lat, lon, country }, depth }, or { link } for one business. */
export const POST: APIRoute = ({ locals, request }) =>
  json(async () => {
    if (!planOf(locals.user!.id).clients) throw new HttpError(upgradeMessage("Creating client sites from Google Maps", "agency"), 402);
    const { what, city, depth, link, lang, country } = await request.json().catch(() => ({}));
    // One business by its Google Maps link (the browser's language and country say how Google lists it).
    if (typeof link === "string")
      return { id: await startLinkSearch(locals.user!.id, link.slice(0, 500), /^[a-z]{2}$/.test(lang) ? lang : "en", /^[a-z]{2}$/.test(country) ? country : "") };
    if (typeof what !== "string" || !what.trim() || what.length > 100) throw new HttpError("Say what kind of business to look for.", 400);
    if (!city || typeof city.label !== "string" || typeof city.country !== "string" || !/^-?[\d.]+$/.test(String(city.lat)) || !/^-?[\d.]+$/.test(String(city.lon)))
      throw new HttpError("Pick a city from the list.", 400);
    const d = Number(depth);
    if (!Number.isInteger(d) || d < 1 || d > 6) throw new HttpError("Depth must be 1 to 6.", 400);
    return { id: await startSearch(locals.user!.id, what.trim(), city, d) };
  });
