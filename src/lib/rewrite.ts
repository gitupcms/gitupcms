/**
 * "Adapt the site to another business": an existing site's texts, service pages and blog posts rewritten with AI
 * for the business its owner types in. The pure parts; the endpoint (api/[owner]/[repo]/[branch]/rewrite.ts)
 * reads the site, runs adaptToBusiness and opens the pull request.
 */
import { manualPlace, placeRepoName, placeSettings, type ManualBusiness, type Place } from "./place.ts";
import type { Business } from "./sitecopy.ts";

export const SETTINGS = "src/content/settings/site.json";

/** The files adaptToBusiness reads and writes: the content folder's texts (images stay on GitHub). */
export const isRewritable = (path: string) => path.startsWith("src/content/") && /\.(md|json)$/.test(path);

const text = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max).trim() : "");

/** The request body `{ business, country? }` as a Place, or `{ error }` when the name or what it does is missing. */
export const parseRewrite = (body: any): { place: Place; country: string } | { error: string } => {
  const b = body?.business && typeof body.business === "object" ? body.business : {};
  const country = /^[a-z]{2}$/i.test(String(body?.country ?? "")) ? String(body.country).toLowerCase() : "";
  const input: ManualBusiness = {
    name: text(b.name),
    field: text(b.field),
    services: Array.isArray(b.services) ? b.services.slice(0, 30).map((s: unknown) => text(s, 100)) : text(b.services, 3000),
    description: text(b.description, 1000),
    phone: text(b.phone, 60),
    email: text(b.email, 200),
    address: text(b.address),
    country,
  };
  const place = manualPlace(input);
  return place ? { place, country } : { error: "Say the business's name and what it does." };
};

/** A typed-in place as the AI rewrite takes it (no Google rating or reviews). */
export const placeBusiness = (p: Place): Business => ({
  name: p.title,
  category: p.category,
  address: p.address,
  rating: "",
  reviews: "",
  userReviews: [],
  categories: p.categories,
  services: p.services,
  description: p.description,
  manual: true,
});

/**
 * The site's settings with the business's details over its text values. Unlike a new site, a value the owner
 * skipped keeps the site's current one: it may be their real phone or email.
 */
export const mergeSettings = (current: Record<string, unknown>, p: Place, country: string) => {
  const next = { ...current };
  for (const [key, value] of Object.entries(placeSettings(p, country))) if (typeof next[key] === "string" && typeof value === "string" && value.trim()) next[key] = value;
  return next;
};

/** The languages to rewrite: astro.config's i18n locales, else the site's src/content/site/<locale>.json files, else English. */
export const siteLocales = (i18nLocales: string[] | undefined, paths: string[]) => {
  if (i18nLocales?.length) return i18nLocales;
  const found = paths.map((p) => p.match(/^src\/content\/site\/([^/]+)\.json$/)?.[1]).filter((l): l is string => Boolean(l));
  return found.length ? found : ["en"];
};

/** Paths whose text the rewrite changed or added, sorted. */
export const changedFiles = (before: Map<string, string | null>, after: Map<string, string>) =>
  [...after].filter(([path, body]) => before.get(path) !== body).map(([path]) => path).sort();

/** A new review branch each time (gitupcms/… shows on the Reviews page), named after the business. */
export const rewriteBranch = (name: string, now = Date.now()) => `gitupcms/rewrite/${placeRepoName(name).slice(0, 40)}-${now.toString(36)}`;
