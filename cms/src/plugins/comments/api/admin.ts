import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { commitFiles, HttpError } from "@/lib/github";
import * as c from "@/plugins/comments/lib/comments";
import { ADMIN_ACTIONS, runAction } from "@/plugins/comments/lib/admin";
import { pluginEnabled, setPlugin } from "@/lib/plugins";
import { commitForReview, reviewMode } from "@/lib/review";
import { loadSite, requireAdmin, requireEditor } from "@/lib/site";

/** { action, ... } for the Comments page. Moderation is for editors and up; settings, install and the rest for admins. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    const action = String(body.action ?? "");
    if (ADMIN_ACTIONS.has(action) || action === "install") requireAdmin(site);
    if (!pluginEnabled(site.owner, site.repo, "comments")) throw new HttpError("Comments are off for this site: turn them on in Plugins.", 409);
    const cs = c.siteByRepo(site.owner, site.repo);
    if (!cs) throw new HttpError("Comments are not set up for this site.", 404);

    if (action === "install") {
      const path = c.componentPathIn((p) => !!site.sha(p));
      const message = "Add the comments component (via Gitupcms)";
      const changes = [{ path, content: Buffer.from(c.componentSource(cs.key, path)).toString("base64") }];
      const repo = { owner: site.owner, repo: site.repo, author: site.author, message, changes };
      if (reviewMode(site)) return { path, review: await commitForReview(site, "comments", message, (branch) => commitFiles(site.octokit, { ...repo, branch })) };
      await commitFiles(site.octokit, { ...repo, branch: site.branch });
      return { path };
    }
    const result = await runAction(cs, action, body, { email: site.user.email, confirm: `${site.owner}/${site.repo}` });
    if (action === "deleteAll") setPlugin(site.owner, site.repo, "comments", false);
    return result;
  });
