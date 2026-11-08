/**
 * "Find businesses on Google Maps": talks to the Google Maps scraper engine (../scraper, google-maps-scraper-kit)
 * and turns a scraped place into a client site's settings.
 */
import { db } from "./db.ts";
import { HttpError } from "./github.ts";
import type { Place, Review } from "./place.ts";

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

/** The job's state, and its places once it is done. Only for the user who started it. */
export const searchResult = async (userId: string, id: string) => {
  const own = db.prepare("SELECT query FROM maps_job WHERE id = ? AND user_id = ?").get(id, userId) as { query: string } | undefined;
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
        }))
      : [];
  return { query: own.query, status, error: (job.Error as string) || null, progress: job.Progress as { percent: number; places: number }, places };
};
