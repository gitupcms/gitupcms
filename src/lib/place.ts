/** A Google Maps place, and what a client site takes from it. No server imports: the Maps wizard uses these too. */
import { splitList } from "./questionnaire.ts";

export type Place = {
  id: string;
  title: string;
  category: string;
  address: string;
  phone: string;
  website: string;
  rating: string;
  reviews: string;
  reviewsLink: string;
  link: string;
  emails: string;
  /** Up to 5 of the place's Google reviews (Google sends no reviewer names to the scraper). */
  userReviews: Review[];
  /** All of the place's Google categories, the first one is `category`. */
  categories?: string[];
  /** The owner's own Services list on Google (only for a place found by its link; often empty). */
  services?: string[];
  /** The owner's description of the business on Google. */
  description?: string;
  /** Google's knowledge-graph id ("/g/113kbp7nn"); a share link carries the same one, which tells the exact business among namesakes. */
  kgmid?: string;
  /** ISO country code of the business itself (a place found by its link); a Maps search uses the searched city's. */
  country?: string;
  /** Typed in by its owner, not found on Google: no rating or reviews, and the AI prompt does not mention Google. */
  manual?: boolean;
};
export type Review = { rating: number; when: string; text: string };

// shortcut: calling codes for the countries we sell in first; add more as needed (else the local number is kept).
const CALLING: Record<string, string> = { tr: "90", us: "1", ca: "1", gb: "44", de: "49", fr: "33", nl: "31", es: "34", it: "39", at: "43", ch: "41", be: "32", ae: "971", sa: "966", az: "994", gr: "30", pt: "351", se: "46", dk: "45", no: "47", pl: "48" };

/** A phone number as WhatsApp wants it: digits with the country code. */
export const whatsappNumber = (phone: string, country: string) => {
  const digits = phone.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits.slice(1);
  if (digits.startsWith("00")) return digits.slice(2);
  const code = CALLING[country.toLowerCase()];
  if (!code) return digits;
  const local = digits.replace(/^0/, "");
  return local.startsWith(code) && local.length > 10 ? local : code + local;
};

/** The template's settings (src/content/settings/site.json) for a place. */
export const placeSettings = (p: Place, country: string) => ({
  brand: p.title,
  ...(p.phone && { phone: p.phone, whatsapp: whatsappNumber(p.phone, country) }),
  // Google rarely has an email: empty hides it (the template's example address must not stay on a real business).
  email: p.emails?.split(/[,;\s]+/)[0] ?? "",
  ...(p.address && { address: p.address }),
  ...(p.reviewsLink && { googleReviewsUrl: p.reviewsLink }),
  ...(Number(p.rating) > 0 && { googleRating: Number(p.rating).toFixed(1) }),
});

/** A business as its owner types it (the template dialog, the chat's business card). Services: a list, or text with one per line or comma. */
export type ManualBusiness = { name?: string; field?: string; services?: string | string[]; description?: string; phone?: string; email?: string; address?: string; country?: string };

/** A typed-in business as a Place, so placeSettings() and the template's AI rewrite take it as they take a Google one; null without a name, or without what it does and its services. */
export const manualPlace = (b: ManualBusiness): Place | null => {
  const s = (v?: string) => (v ?? "").trim();
  const services = Array.isArray(b.services) ? b.services.map((x) => x.trim()).filter(Boolean) : splitList(b.services ?? "");
  if (!s(b.name) || (!s(b.field) && !services.length)) return null;
  return {
    id: "manual",
    title: s(b.name),
    category: s(b.field),
    categories: s(b.field) ? [s(b.field)] : [],
    services,
    description: s(b.description),
    address: s(b.address),
    phone: s(b.phone),
    emails: s(b.email),
    website: "",
    rating: "",
    reviews: "",
    reviewsLink: "",
    link: "",
    userReviews: [],
    country: s(b.country).toLowerCase(),
    manual: true,
  };
};

// shortcut: only English and Turkish request words ("create a website for", "web sitesi oluştur") are dropped; add languages as needed.
const REQUEST_WORDS = new Set("a an the my our me please create build make new website web site page for i want need bir benim bana için lütfen oluştur oluşturun kur kurun yap yapın yeni istiyorum sitesi websitesi sayfası".split(" "));

/** What a business does, from a chat message like "buzdolabı tamirci web sitesi oluştur" → "buzdolabı tamirci"; "" for a link. */
export const guessField = (message: string) =>
  /https?:\/\//i.test(message)
    ? ""
    : message
        .split(/\s+/)
        .filter((w) => w && !REQUEST_WORDS.has(w.toLocaleLowerCase("tr").replace(/[.,!?:;]+$/, "")))
        .join(" ")
        .replace(/[.,!?:;]+$/, "")
        .slice(0, 80);

/** A repository name for a place: "Kadıköy Diş Kliniği" -> "kadikoy-dis-klinigi". */
export const placeRepoName = (title: string) =>
  title
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "") || "site";
