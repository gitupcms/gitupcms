import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { complete } from "@/lib/ai";
import { HttpError } from "@/lib/github";
import { loadSite, requireEditor } from "@/lib/site";

const TASKS = {
  title: "Write an SEO meta title of 50-60 characters.",
  description: "Write an SEO meta description of 120-155 characters that makes people want to click.",
  slug: "Write a short URL slug: lowercase ASCII words joined by hyphens, at most 60 characters, no stop words.",
} as const;

/** { task, title, description, slug, body } -> { text }. The text is a suggestion; the editor still has to save it. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    const task = TASKS[body.task as keyof typeof TASKS];
    if (!task) throw new HttpError("Unknown task.", 400);
    const field = (k: string, n: number) => (typeof body[k] === "string" ? body[k].slice(0, n) : "");
    const text = await complete(
      `You are an SEO editor. ${task} Use the same language as the content. Reply with the text only, no quotes or explanation.`,
      `Current title: ${field("title", 300)}\nCurrent description: ${field("description", 500)}\nCurrent slug: ${field("slug", 200)}\n\nContent:\n${field("body", 6000)}`,
    );
    return { text: body.task === "slug" ? text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : text.split("\n")[0] };
  });
