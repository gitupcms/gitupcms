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
    const t = site.t;
    const body = await ctx.request.json();
    const me = site.user.name || site.user.email;
    const id = Number(body.id);
    const found = () => fb.pin(site.owner, site.repo, id) ?? (() => { throw new HttpError(t("visual.err.fbGone"), 404); })();
    switch (body.action) {
      case "list":
        return { pins: fb.listPins(site.owner, site.repo).map((p) => ({ ...p, mine: fb.isAuthor(p, { id: site.user.id, name: me }) })), me, canEdit: site.canEdit, canAdmin: site.canAdmin };
      case "add": {
        const p = { path: str(body.path, 500), selector: str(body.selector, 1000), snippet: str(body.snippet, 300).trim(), html: str(body.html, 300), note: str(body.note, 2000).trim() };
        if (!p.path.startsWith("/") || !p.selector || !p.note) throw new HttpError(t("visual.err.fbPick"), 400);
        return { id: fb.addPin(site.owner, site.repo, { ...p, author: me, authorId: site.user.id, role: site.member?.role ?? "owner" }) };
      }
      case "status": {
        requireEditor(site);
        found();
        fb.setPinStatus(site.owner, site.repo, id, body.status === "done" ? "done" : "open", me);
        return {};
      }
      case "delete": {
        if (!fb.isAuthor(found(), { id: site.user.id, name: me }) && !site.canAdmin) throw new HttpError(t("visual.err.fbDelete"), 403);
        fb.deletePin(site.owner, site.repo, id);
        return {};
      }
      case "prompt": {
        requireEditor(site);
        const ids = new Set((Array.isArray(body.ids) ? body.ids : []).map(Number));
        const pins = fb.listPins(site.owner, site.repo).filter((p) => p.status === "open" && (!ids.size || ids.has(p.id)));
        if (!pins.length) throw new HttpError(t("visual.err.fbNone"), 400);
        return { prompt: fb.agentPrompt(site, pins) };
      }
    }
    throw new HttpError(t("visual.err.unknownAction"), 400);
  });
