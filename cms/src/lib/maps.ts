/**
 * "Find businesses on Google Maps": talks to the Google Maps scraper engine (../scraper, google-maps-scraper-kit)
 * and turns a scraped place into a client site's settings.
 */
import { db } from "./db.ts";
import { HttpError } from "./github.ts";
import type { Place, Review } from "./place.ts";

// A place the user pastes a link to: Google's share links resolve to a page that names the business.
const GOOGLE_HOST = /^(?:(?:www|maps)\.google\.[a-z.]{2,6}|share\.google|maps\.app\.goo\.gl|goo\.gl|g\.co)$/;

/** The business a Google Maps link points to: its name, and its position when the link has one. */
export const resolvePlaceLink = async (link: string) => {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    throw new HttpError("Paste a Google Maps link.", 400);
  }
  // Only Google's own hosts are ever requested (no way to point this server at an internal address).
  for (let hop = 0; hop < 6; hop++) {
    if (url.protocol !== "https:" || !GOOGLE_HOST.test(url.hostname)) throw new HttpError("That is not a Google Maps link.", 400);
    const named = nameOf(url);
    if (named) return named;
    const res = await fetch(url, { redirect: "manual", headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10_000) }).catch(() => {
      throw new HttpError("Could not open the link.", 502);
    });
    const next = res.headers.get("location");
    if (!next || res.status < 300 || res.status > 399) break;
    url = new URL(next, url);
  }
  throw new HttpError("Could not find the business in that link. Open it in Google Maps and paste the address bar link.", 400);
};

/** Name (and lat/lon) from a /maps/place/NAME/@lat,lon URL, or a search URL's q. */
export const nameOf = (url: URL) => {
  const decode = (v: string) => decodeURIComponent(v.replace(/\+/g, " ")).trim();
  const place = /^\/maps\/(?:place|search)\/([^/@]+)/.exec(url.pathname);
  const q = url.pathname === "/search" ? url.searchParams.get("q") : url.pathname === "/maps/search/" ? url.searchParams.get("query") : null;
  const name = place ? decode(place[1]) : q?.trim();
  if (!name || /^-?[\d.]+,\s*-?[\d.]+$/.test(name)) return null;
  const at = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(url.pathname);
  const kg = url.searchParams.get("kgmid") ?? /!16s(%2Fg%2F[\w-]+)/.exec(url.href)?.[1];
  return { name: name.slice(0, 200), lat: at?.[1], lon: at?.[2], lang: url.searchParams.get("hl") ?? undefined, kgmid: kg ? decodeURIComponent(kg) : undefined };
};

export const mapsEnabled = () => Boolean(process.env.SCRAPER_URL);

const engine = async (path: string, init: RequestInit = {}) => {
  const res = await fetch(`${process.env.SCRAPER_URL!.replace(/\/$/, "")}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(process.env.SCRAPER_API_KEY ? { "x-api-key": process.env.SCRAPER_API_KEY } : {}) },
    signal: AbortSignal.timeout(20_000),
  }).catch(() => {
    throw new HttpError("The Google Maps scraper is not running.", 503);
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new HttpError(`Google Maps scraper: ${body?.error ?? body?.message ?? res.statusText}`, res.status === 422 ? 400 : 502);
  return body;
};

// Jobs live in the engine; this table only says whose they are.
db.exec(`CREATE TABLE IF NOT EXISTS maps_job (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  query TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
)`);
// Jobs started from a pasted link remember the business's knowledge-graph id, to pick the exact one among namesakes.
if (!(db.prepare("PRAGMA table_info(maps_job)").all() as { name: string }[]).some((c) => c.name === "kgmid")) db.exec("ALTER TABLE maps_job ADD COLUMN kgmid TEXT");

export type City = { label: string; lat: string; lon: string; country: string };
export const findCities = (q: string): Promise<City[]> => engine(`/api/v1/cities?q=${encodeURIComponent(q.slice(0, 100))}`).then((c) => c ?? []);

/** Starts a search: about 20 places per depth step, up to Google's ~120. */
export const startSearch = async (userId: string, what: string, city: City, depth: number) => {
  const keyword = `${what} ${city.label.split(",")[0]}`;
  const { id } = await engine("/api/v1/jobs", {
    method: "POST",
    body: JSON.stringify({ name: keyword, keywords: [keyword], lang: city.country.toLowerCase() === "tr" ? "tr" : "en", country: city.country.toLowerCase(), lat: city.lat, lon: city.lon, depth, max_time: 900, reviews_max: 5 }),
  });
  db.prepare("INSERT INTO maps_job (id, user_id, query) VALUES (?, ?, ?)").run(id, userId, keyword);
  return id as string;
};

// The engine's complete_address: a JSON object with the country's ISO code.
const countryOf = (json: string | undefined) => {
  try {
    return String(JSON.parse(json || "{}").country ?? "");
  } catch {
    return "";
  }
};

// The engine's user_reviews: a JSON list of { Rating, When, Description }; reviews with no text are left out.
const reviewsOf = (json: string | undefined): Review[] => {
  try {
    return (JSON.parse(json || "[]") as { Rating: number; When: string; Description: string }[])
      .filter((r) => r.Description?.trim())
      .map((r) => ({ rating: r.Rating, when: r.When ?? "", text: r.Description.trim() }));
  } catch {
    return [];
  }
};

/** Starts a search for the one business a pasted link points to; `lang` and `country` are the user's own (their browser's). */
export const startLinkSearch = async (userId: string, link: string, lang: string, country: string) => {
  const { name, lat, lon, lang: urlLang, kgmid } = await resolvePlaceLink(link);
  const { id } = await engine("/api/v1/jobs", {
    method: "POST",
    body: JSON.stringify({ name, keywords: [name], lang: urlLang || lang, country, ...(lat && lon && { lat, lon }), ...(kgmid && /^\/[gm]\/[\w-]{2,40}$/.test(kgmid) && { kgmid }), depth: 1, max_time: 300, reviews_max: 5 }),
  });
  db.prepare("INSERT INTO maps_job (id, user_id, query, kgmid) VALUES (?, ?, ?, ?)").run(id, userId, name, kgmid ?? null);
  return id as string;
};

/** The job's state, and its places once it is done. Only for the user who started it. */
export const searchResult = async (userId: string, id: string) => {
  const own = db.prepare("SELECT query, kgmid FROM maps_job WHERE id = ? AND user_id = ?").get(id, userId) as { query: string; kgmid: string | null } | undefined;
  if (!own) throw new HttpError("Search not found.", 404);
  const job = await engine(`/api/v1/jobs/${encodeURIComponent(id)}`);
  const status = job.Status as string;
  const places: Place[] =
    status === "ok"
      ? ((await engine(`/api/v1/jobs/${encodeURIComponent(id)}/download?format=json`)) as Record<string, string>[]).map((r, i) => ({
          id: r.place_id || r.cid || String(i),
          title: r.title,
          category: r.category,
          // Google puts the name in front of some addresses.
          address: r.address?.startsWith(`${r.title}, `) ? r.address.slice(r.title.length + 2) : r.address,
          phone: r.phone,
          website: r.website,
          rating: r.review_rating,
          reviews: r.review_count,
          reviewsLink: r.reviews_link,
          link: r.link,
          emails: r.emails,
          userReviews: reviewsOf(r.user_reviews),
          categories: (r.categories || r.category || "").split(" | ").filter(Boolean),
          description: r.descriptions || "",
          services: (r.services || "").split(" | ").filter(Boolean),
          country: countryOf(r.complete_address),
          kgmid: r.kgmid || "",
        }))
      : [];
  return { query: own.query, kgmid: own.kgmid, status, error: (job.Error as string) || null, progress: job.Progress as { percent: number; places: number }, places };
};
