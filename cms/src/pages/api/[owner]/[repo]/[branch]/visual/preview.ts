import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { loadSite, requireAdmin } from "@/lib/site";
import { devPreview, devPreviewEnabled } from "@/lib/devserver";
import { checkPreviewUrl, previewUrl, savePreviewUrl } from "@/lib/visual";

const MAX_HTML = 8 * 1024 * 1024;

// gitupcms-wait: the editor reloads the frame (a sandboxed frame may not refresh itself).
const page = (message: string, status: number, refresh = false) =>
  new Response(`<!doctype html><meta charset="utf-8">${refresh ? '<meta name="gitupcms-wait">' : ""}<body style="font:14px system-ui;color:#888;display:grid;place-items:center;height:90vh;margin:0;white-space:pre-wrap;text-align:center">${message.replace(/</g, "&lt;")}</body>`, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });

/**
 * The preview site's page at `?path=`, served from our origin so the editor can reach into its DOM.
 * Its scripts are removed and blocked by CSP: the page runs with the CMS session, so site code must not run here.
 * Assets still load from the real site through <base>.
 */
export const GET: APIRoute = async (ctx) => {
  let site;
  try {
    site = await loadSite(ctx);
  } catch (e: any) {
    return page(e.message, e.status ?? 500);
  }
  let base = await previewUrl(site);
  if (!base && devPreviewEnabled()) {
    const dev = devPreview(site);
    if ("step" in dev) return page(`${dev.step}… ${dev.progress}%`, 200, true);
    if ("error" in dev) return page(`The site could not start:\n\n${dev.error}\n\nPress reload to try again, or set a preview URL.`, 502);
    base = dev.url;
  }
  if (!base) return page("Set a preview URL to see the site here.", 404);
  const origin = new URL(base).origin;
  const target = new URL((ctx.url.searchParams.get("path") || "/").replace(/^\/*/, "/"), origin);
  if (target.origin !== origin) return page("Outside the preview site.", 400);

  let res: Response;
  try {
    res = await fetch(target, { headers: { Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
  } catch (e: any) {
    return page(`Could not reach ${origin}: ${e.cause?.code ?? e.message}`, 502);
  }
  if (!(res.headers.get("content-type") ?? "").includes("text/html")) return page(`${target.pathname} is not an HTML page.`, 415);
  const html = (await res.text()).slice(0, MAX_HTML);
  const cleaned = html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<base\b[^>]*>/gi, "")
    .replace(/<meta[^>]+http-equiv=["']?refresh[^>]*>/gi, "");
  const final = new URL(res.url || target.href);
  const head = `<base href="${final.href.replace(/"/g, "&quot;")}"><meta name="gitupcms-path" content="${(final.pathname + final.search).replace(/"/g, "&quot;")}">`;
  const body = /<head[^>]*>/i.test(cleaned) ? cleaned.replace(/<head[^>]*>/i, (m) => m + head) : head + cleaned;
  return new Response(body, {
    status: res.status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "script-src 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'self'",
      "Cache-Control": "no-store",
    },
  });
};

/** { previewUrl } — admins pick which site (deployed or `astro dev`) the editor shows. null resets to the default. */
export const PUT: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireAdmin(site);
    const url = checkPreviewUrl((await ctx.request.json()).previewUrl);
    savePreviewUrl(site, url);
    return { previewUrl: await previewUrl(site) };
  });
