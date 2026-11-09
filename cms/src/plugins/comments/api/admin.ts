import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { commitFiles, HttpError } from "@/lib/github";
import * as c from "@/plugins/comments/lib/comments";
import { pluginEnabled, setPlugin } from "@/lib/plugins";
import { commitForReview, reviewMode } from "@/lib/review";
import { loadSite, requireAdmin, requireEditor } from "@/lib/site";

// Moderation is for editors and up; settings, email, export and deleting everything for admins.
const ADMIN = new Set(["settings", "saveSettings", "emailPreview", "testEmail", "install", "export", "deleteAll"]);
const EDIT = new Set(["moderate", "edit", "deletePage", "ban", "unban", "deleteAllByUser", "setNotifications"]);

/** { action, ... } for the Comments page. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    const action = String(body.action ?? "");
    if (ADMIN.has(action)) requireAdmin(site);
    if (!pluginEnabled(site.owner, site.repo, "comments")) throw new HttpError("Comments are off for this site: turn them on in Plugins.", 409);
    const cs = c.siteByRepo(site.owner, site.repo);
    if (!cs) throw new HttpError("Comments are not set up for this site.", 404);
    const key = cs.key;
    const id = String(body.id ?? "");
    const email = site.user.email;

    switch (action) {
      case "stats":
        return c.stats(key);
      case "list":
        return c.listComments(key, body);
      case "pages":
        return c.listPages(key);
      case "log":
        return c.moderationLog(key, id);
      case "moderate":
        return c.moderate(key, Array.isArray(body.ids) ? body.ids : [id], body.status, email);
      case "edit":
        return c.adminEdit(key, id, body.body);
      case "deletePage":
        return c.deletePage(key, id);
      case "users":
        return c.listCommenters(key, body);
      case "userComments":
        return c.commenterComments(key, id);
      case "ban":
      case "unban":
        return c.ban(key, id, action === "ban");
      case "deleteAllByUser":
        return c.deleteAllBy(key, id, email);
      case "setNotifications":
        return c.adminSetNotifications(key, id, !!body.enabled);
      case "settings":
        return c.publicSettings(cs);
      case "saveSettings":
        return c.publicSettings(c.saveSettings(cs, body.settings ?? {}));
      case "emailPreview":
        return { html: c.emailPreview(body.settings ? { ...cs, ...pickBranding(body.settings) } : cs, ["new-comment", "reply", "like"].includes(body.type) ? body.type : "new-comment") };
      case "testEmail":
        await c.sendTestEmail(cs, email);
        return { to: email };
      case "export":
        return c.exportData(key);
      case "deleteAll": {
        if (body.confirm !== `${site.owner}/${site.repo}`) throw new HttpError(`Type ${site.owner}/${site.repo} to confirm.`, 400);
        const result = c.deleteAllData(key);
        setPlugin(site.owner, site.repo, "comments", false);
        return result;
      }
      case "install": {
        const message = "Add WuppyComments component (via WuppyCMS)";
        const changes = [{ path: c.COMPONENT_PATH, content: Buffer.from(c.componentSource(key)).toString("base64") }];
        const repo = { owner: site.owner, repo: site.repo, author: site.author, message, changes };
        if (reviewMode(site)) return { path: c.COMPONENT_PATH, review: await commitForReview(site, "comments", message, (branch) => commitFiles(site.octokit, { ...repo, branch })) };
        await commitFiles(site.octokit, { ...repo, branch: site.branch });
        return { path: c.COMPONENT_PATH };
      }
      default:
        throw new HttpError("Unknown action.", 400);
    }
  });

// The live preview in Settings uses the form's unsaved branding.
const pickBranding = (s: any) => ({
  accentColor: typeof s.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(s.accentColor) ? s.accentColor : null,
  logoUrl: typeof s.logoUrl === "string" && /^https:\/\//i.test(s.logoUrl) ? s.logoUrl : null,
  footerText: typeof s.footerText === "string" && s.footerText.trim() ? s.footerText.slice(0, 300) : null,
});
