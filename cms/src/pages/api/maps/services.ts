import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { aiEnabled, complete } from "@/lib/ai";
import { HttpError } from "@/lib/github";

// What each kind of suggestion asks the AI for; all of them return a JSON array of strings.
const KINDS = {
  services: "the services a local business offers. Return only a JSON array of 8 to 10 short service names (2-4 words each), most typical first. Stay inside the business's field.",
  fields: "what kind of local business the owner means. Return only a JSON array of 4 short names for the business's field (2-4 words each, as a customer would search for it), the closest first.",
  names: "names for a new local business's website and brand. Return only a JSON array of 5 short, memorable brand names (1-3 words) that fit its field and place. No made-up facts.",
  descriptions: "one-sentence descriptions of a local business for its website. Return only a JSON array of 3 different descriptions (at most 25 words each) built from what you were given. No founding year, prices, awards or other facts you were not given.",
} as const;

/**
 * AI suggestions for a business, for when Google has no list or the owner types the business in:
 * { kind?: "services" | "fields" | "names" | "descriptions", name, categories, services?, description, lang } → { services } (the list, whatever the kind).
 * AI only, so it works without the Maps scraper and on any plan (own sites from a template use it too).
 */
export const POST: APIRoute = ({ request }) =>
  json(async () => {
    if (!aiEnabled()) return { services: [] };
    const { kind, name, categories, services, description, lang } = await request.json().catch(() => ({}));
    const ask = KINDS[(typeof kind === "string" && kind in KINDS ? kind : "services") as keyof typeof KINDS];
    if (typeof name !== "string" || !name.trim() || name.length > 200) throw new HttpError("Say which business.", 400);
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((c): c is string => typeof c === "string").slice(0, 12).map((c) => c.slice(0, 100)) : []);
    const cats = list(categories);
    const offered = list(services);
    const about = typeof description === "string" ? description.slice(0, 800) : "";
    const code = typeof lang === "string" && /^[a-z]{2}$/.test(lang) ? lang : "en";
    const reply = await complete(
      `You suggest ${ask} Write them in the language with code "${code}".`,
      `Business: ${name}\nField: ${cats.join(", ") || "unknown"}${offered.length ? `\nServices: ${offered.join(", ")}` : ""}${about ? `\nDescription: ${about}` : ""}`,
      { timeoutMs: 60_000 },
    );
    const out = JSON.parse(reply.replace(/^```\w*\n?|```$/g, "").trim());
    return { services: Array.isArray(out) ? [...new Set(out.filter((x: unknown): x is string => typeof x === "string").map((x: string) => x.trim()).filter(Boolean))].slice(0, 12) : [] };
  });
