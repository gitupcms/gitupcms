import type { APIRoute } from "astro";
import { devPreview, devPreviewEnabled } from "@/lib/devserver";
import { EDIT_COMPONENT_PATH } from "@/lib/editloader";
import { renewReturn, signEditToken } from "@/lib/edittoken";
import { readBlob } from "@/lib/github";
import { loadSite } from "@/lib/site";
import { previewUrl } from "@/lib/visual";

const page = (message: string, status: number, refresh = false) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>View site</title>${refresh ? '<meta http-equiv="refresh" content="2">' : ""}<body style="font:14px system-ui;color:#888;background:#111;display:grid;place-items:center;height:90vh;margin:0;white-space:pre-wrap;text-align:center">${message.replace(/</g, "&lt;")}</body>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );

/**
 * "View site": the live site, else (a site not deployed yet) the local `astro dev` copy the AI Editor also uses.
 * The dev server is its own origin, so the site's code runs there, never with the CMS session.
 */
export const GET: APIRoute = async (ctx) => {
  let site;
  try {
    site = await loadSite(ctx);
  } catch (e: any) {
    const back = renewReturn(ctx.url);
    if (back) return ctx.redirect(back, 302);
    return page(e.message, e.status ?? 500);
  }
  // ?path=/en/blog/x/ (the AI Editor's page): that page of the site. Only a path, never another host.
  const path = ctx.url.searchParams.get("path") ?? "";
  const at = (base: string) => (/^\/(?!\/)/.test(path) ? new URL(path.slice(1), base.endsWith("/") ? base : `${base}/`).href : base);
  const live = await previewUrl(site);
  if (live) {
    const target = new URL(at(live));
    const user = ctx.locals.user;
    if (site.canEdit && user) {
      const origin = new URL(live).origin;
      const token = signEditToken({ userId: user.id, owner: site.owner, repo: site.repo, branch: site.branch, origin });
      // After "#" the token reaches no server log. Sites whose loader is older read it from the query until their next Redeploy.
      const loader = site.tree.entries.find((e) => e.type === "blob" && e.path === EDIT_COMPONENT_PATH);
      const source = loader && (await readBlob(site.octokit, site.owner, site.repo, loader).catch(() => null));
      if (source?.includes("inHash")) target.hash = `gitupcms_edit=${token}`;
      else target.searchParams.set("gitupcms_edit", token);
    }
    return ctx.redirect(target.href, 302);
  }
  if (!devPreviewEnabled()) return page("This site has no address yet.\n\nSet the Website field of the GitHub repo (or the Preview URL in the AI Editor) once it is deployed.", 404);
  const dev = devPreview(site);
  if ("url" in dev) return ctx.redirect(at(dev.url), 302);
  if ("step" in dev) return page(`The site is not deployed yet, so it is starting here.\n\n${ctx.locals.t(dev.step)}… ${dev.progress}%`, 200, true);
  return page(`The site could not start:\n\n${dev.error}\n\nReload to try again.`, 502);
};
