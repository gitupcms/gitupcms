/**
 * Feedback pins: { action: "list" | "add" | "status" | "delete" | "prompt", ... }. Every member can pin and read
 * feedback (viewers too: that's how a client asks for a change without editing); editors mark it done; the author
 * or an admin deletes it.
 */
import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { loadSite, requireEditor } from "@/lib/site";
import * as fb from "@/lib/feedback";

const str = (v: unknown, max: number) => String(v ?? "").slice(0, max);

export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    const body = await ctx.request.json();
    const me = site.user.name || site.user.email;
    const id = Number(body.id);
    const found = () => fb.pin(site.owner, site.repo, id) ?? (() => { throw new HttpError("That feedback is gone.", 404); })();
    switch (body.action) {
      case "list":
        return { pins: fb.listPins(site.owner, site.repo), me, canEdit: site.canEdit, canAdmin: site.canAdmin };
      case "add": {
        const p = { path: str(body.path, 500), selector: str(body.selector, 1000), snippet: str(body.snippet, 300).trim(), html: str(body.html, 300), note: str(body.note, 2000).trim() };
        if (!p.path.startsWith("/") || !p.selector || !p.note) throw new HttpError("Pick an element and say what to change.", 400);
        return { id: fb.addPin(site.owner, site.repo, { ...p, author: me, role: site.member?.role ?? "owner" }) };
      }
      case "status": {
        requireEditor(site);
        found();
        fb.setPinStatus(site.owner, site.repo, id, body.status === "done" ? "done" : "open", me);
        return {};
      }
      case "delete": {
        if (found().author !== me && !site.canAdmin) throw new HttpError("Only its author or an admin can delete this.", 403);
        fb.deletePin(site.owner, site.repo, id);
        return {};
      }
      case "prompt": {
        requireEditor(site);
        const ids = new Set((Array.isArray(body.ids) ? body.ids : []).map(Number));
        const pins = fb.listPins(site.owner, site.repo).filter((p) => p.status === "open" && (!ids.size || ids.has(p.id)));
        if (!pins.length) throw new HttpError("No open feedback.", 400);
        return { prompt: fb.agentPrompt(site, pins) };
      }
    }
    throw new HttpError("Unknown action.", 400);
  });
