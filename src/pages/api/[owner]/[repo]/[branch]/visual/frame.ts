import type { APIRoute } from "astro";
import { loadSite } from "@/lib/site";
import { devPreview, devPreviewEnabled } from "@/lib/devserver";
import { enterUrl, livePreviewEnabled } from "@/lib/previewproxy";
import { previewUrl } from "@/lib/visual";
import { assertPublicUrl } from "@/lib/publicurl";

// gitupcms-wait: the editor reloads the frame (as visual/preview does).
const page = (message: string, status: number, refresh = false) =>
  new Response(`<!doctype html><meta charset="utf-8">${refresh ? '<meta name="gitupcms-wait">' : ""}<body style="font:14px system-ui;color:#888;display:grid;place-items:center;height:90vh;margin:0;white-space:pre-wrap;text-align:center">${message.replace(/</g, "&lt;")}</body>`, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });

/**
 * The live preview (scripts on) of `?path=`: redirects the editor's frame to the site's own preview subdomain
 * (src/lib/previewproxy.ts). Like visual/preview, opening it starts or syncs the site's astro dev.
 */
export const GET: APIRoute = async (ctx) => {
  if (!livePreviewEnabled()) return page(ctx.locals.t("visual.err.liveOff"), 404);
  let site;
  try {
    site = await loadSite(ctx);
  } catch (e: any) {
    return page(e.message, e.status ?? 500);
  }
  const t = ctx.locals.t;
  let base = await previewUrl(site);
  try {
    if (base) await assertPublicUrl(base, t);
  } catch (e: any) {
    return page(e.message, 400);
  }
  if (!base && devPreviewEnabled()) {
    const dev = devPreview(site);
    if ("step" in dev) return page(`${t(dev.step)}… ${dev.progress}%`, 200, true);
    if ("error" in dev) return page(t("visual.err.couldNotStart", { error: dev.error }), 502);
    base = dev.url;
  }
  if (!base) return page(t("visual.err.setPreview"), 404);
  const path = (ctx.url.searchParams.get("path") || "/").replace(/^\/*/, "/");
  return new Response(null, { status: 302, headers: { Location: enterUrl(`${site.owner}/${site.repo}/${site.branch}`, base, path), "Cache-Control": "no-store" } });
};
