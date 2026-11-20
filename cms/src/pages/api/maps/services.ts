import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { aiEnabled, complete } from "@/lib/ai";
import { HttpError } from "@/lib/github";
import { planOf, upgradeMessage } from "@/lib/plans";

/** Services a business like this could offer, for when Google has no Services list: { name, categories, description, lang } → { services }. */
export const POST: APIRoute = ({ locals, request }) =>
  json(async () => {
    if (!planOf(locals.user!.id).clients) throw new HttpError(upgradeMessage("Creating client sites from Google Maps", "agency"), 402);
    if (!aiEnabled()) return { services: [] };
    const { name, categories, description, lang } = await request.json().catch(() => ({}));
    if (typeof name !== "string" || !name.trim() || name.length > 200) throw new HttpError("Say which business.", 400);
    const cats = Array.isArray(categories) ? categories.filter((c) => typeof c === "string").slice(0, 10) : [];
    const about = typeof description === "string" ? description.slice(0, 800) : "";
    const code = typeof lang === "string" && /^[a-z]{2}$/.test(lang) ? lang : "en";
    const reply = await complete(
      `You suggest the services a local business offers. Return only a JSON array of 8 to 10 short service names (2-4 words each), most typical first, written in the language with code "${code}". Stay inside the business's field.`,
      `Business: ${name}\nGoogle categories: ${cats.join(", ") || "unknown"}${about ? `\nDescription: ${about}` : ""}`,
      { timeoutMs: 60_000 },
    );
    const list = JSON.parse(reply.replace(/^```\w*\n?|```$/g, "").trim());
    return { services: Array.isArray(list) ? [...new Set(list.filter((x: unknown): x is string => typeof x === "string").map((x: string) => x.trim()).filter(Boolean))].slice(0, 12) : [] };
  });
