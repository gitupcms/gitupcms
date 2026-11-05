import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { ensureSite } from "@/lib/comments";
import { isPlugin, setPlugin } from "@/lib/plugins";
import { loadSite, requireAdmin } from "@/lib/site";

/** { plugin, enabled } switches a plugin on or off for this site. Turning one off keeps its data. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireAdmin(site);
    const { plugin, enabled } = await ctx.request.json();
    if (!isPlugin(plugin) || typeof enabled !== "boolean") throw new HttpError("Invalid plugin.", 400);
    if (plugin === "comments" && enabled) ensureSite(site.owner, site.repo, { domain: site.homepage?.replace(/^https:\/\//, "") ?? "", notifyEmail: site.user.email });
    setPlugin(site.owner, site.repo, plugin, enabled);
    return { plugin, enabled };
  });
