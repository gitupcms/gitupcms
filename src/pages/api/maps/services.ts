import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { aiEnabled, complete } from "@/lib/ai";
import { HttpError } from "@/lib/github";
import { parsePalettes } from "@/lib/palette";
import { parseAllSuggestions, parseSubServices } from "@/lib/suggestions";

// What each kind of suggestion asks the AI for; all of them return a JSON array of strings.
const KINDS = {
  services: "the services a local business offers. Return only a JSON array of 8 to 10 short service names (2-4 words each), most typical first. Stay inside the business's field.",
  fields: "what kind of local business the owner means. Return only a JSON array of 4 short names for the business's field (2-4 words each, as a customer would search for it), the closest first.",
  names: "names for a new local business's website and brand. Return only a JSON array of 5 short, memorable brand names (1-3 words) that fit its field and place. No made-up facts.",
  descriptions: "one-sentence descriptions of a local business for its website. Return only a JSON array of 3 different descriptions (at most 25 words each) built from what you were given. No founding year, prices, awards or other facts you were not given.",
} as const;

// Every card of the own-business chat at once, so each is ready when it opens.
const ALL =
  'everything a new local business\'s website needs, from what the owner typed. Return only a JSON object: {"fields": 4 short names for the business\'s field (2-4 words, as a customer would search for it, the closest first), "names": 5 short, memorable brand names (1-3 words) that fit the field, "services": 8 to 10 short service names (2-4 words, most typical first, inside the field), "descriptions": 3 different one-sentence descriptions (at most 25 words each) that write the brand name exactly as {name}, "subServices": an object with one key per name in "services" (written exactly the same) whose value is 4 to 8 short sub-services of that service (2-4 words each)}. No founding year, prices, awards or other facts you were not given.';

// The sub-services card's lists for services the owner picked or typed (the "all" reply covers its own services).
const SUBS =
  'the sub-services of each of a local business\'s services, shown under the service in its website\'s menu. Return only a JSON object: {"subServices": {"<each service in Services, written exactly the same>": 4 to 8 short sub-services of it (2-4 words each), inside the business\'s field}}.';

// The colour card: four directions, or the one the owner described in their own words.
const PALETTES =
  'colour palettes for a local business\'s website, that fit its field and clearly differ from each other. Return only a JSON array of objects {"name": 2-word name, "note": what it feels like (3-6 words), "main": a dark hex colour for headings and dark bands, "accent": a hex colour for buttons and highlights}. White text sits on both colours, so accent is a medium or dark tone. Hex colours are #rrggbb.';

/**
 * AI suggestions for a business, for when Google has no list or the owner types the business in:
 * { kind?: "services" | "fields" | "names" | "descriptions", name, categories, services?, description, lang } → { services } (the list, whatever the kind);
 * { kind: "all", … } → { all: { fields, names, services, descriptions }, subServices } in one AI call (descriptions say {name} for the brand);
 * { kind: "subServices", services, … } → { subServices: { service: [sub-services] } } for the services given.
 * { kind: "palettes", wish?, … } → { palettes: [{ name, note, main, accent }] }: four, or the one in the owner's words.
 * AI only, so it works without the Maps scraper and on any plan (own sites from a template use it too).
 */
export const POST: APIRoute = ({ request }) =>
  json(async () => {
    const { kind, name, categories, services, description, lang, wish } = await request.json().catch(() => ({}));
    const all = kind === "all";
    const subs = kind === "subServices";
    if (!aiEnabled()) return kind === "palettes" ? { palettes: [] } : all ? { all: parseAllSuggestions(""), subServices: {} } : subs ? { subServices: {} } : { services: [] };
    const colours = kind === "palettes";
    const wanted = colours && typeof wish === "string" ? wish.trim().slice(0, 200) : "";
    const ask = colours ? PALETTES + (wanted ? " Return exactly 1 palette, the colours the owner asks for." : " Return exactly 4.") : all ? ALL : subs ? SUBS : KINDS[(typeof kind === "string" && kind in KINDS ? kind : "services") as keyof typeof KINDS];
    if (typeof name !== "string" || !name.trim() || name.length > 200) throw new HttpError("Say which business.", 400);
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((c): c is string => typeof c === "string").slice(0, 12).map((c) => c.slice(0, 100)) : []);
    const cats = list(categories);
    const offered = list(services);
    const about = typeof description === "string" ? description.slice(0, 800) : "";
    const code = typeof lang === "string" && /^[a-z]{2}$/.test(lang) ? lang : "en";
    const reply = await complete(
      `You suggest ${ask} Write them in the language with code "${code}".`,
      `Business: ${name}\nField: ${cats.join(", ") || "unknown"}${offered.length ? `\nServices: ${offered.join(", ")}` : ""}${about ? `\nDescription: ${about}` : ""}${wanted ? `\nColours the owner asks for: ${wanted}` : ""}`,
      { timeoutMs: 60_000 },
    );
    if (colours) return { palettes: parsePalettes(reply) };
    if (all) return { all: parseAllSuggestions(reply), subServices: parseSubServices(reply) };
    if (subs) return { subServices: parseSubServices(reply) };
    const out = JSON.parse(reply.replace(/^```\w*\n?|```$/g, "").trim());
    return { services: Array.isArray(out) ? [...new Set(out.filter((x: unknown): x is string => typeof x === "string").map((x: string) => x.trim()).filter(Boolean))].slice(0, 12) : [] };
  });
