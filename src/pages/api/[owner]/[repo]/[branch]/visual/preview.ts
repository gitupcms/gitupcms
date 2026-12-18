import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { loadSite, requireAdmin } from "@/lib/site";
import { devPreview, devPreviewEnabled } from "@/lib/devserver";
import { checkPreviewUrl, previewUrl, savePreviewUrl } from "@/lib/visual";
import { assertPublicUrl } from "@/lib/publicurl";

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
  const origin = new URL(base).origin;
  const target = new URL((ctx.url.searchParams.get("path") || "/").replace(/^\/*/, "/"), origin);
  if (target.origin !== origin) return page(t("visual.err.outside"), 400);

  let res: Response;
  let url = target;
  try {
    // Redirects one at a time: each hop is checked like the preview URL (a public site may redirect to a private address).
    for (let hops = 0; ; hops++) {
      res = await fetch(url, { headers: { Accept: "text/html" }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
      const next = res.status >= 300 && res.status < 400 && res.headers.get("location");
      if (!next || hops >= 5) break;
      url = new URL(next, url);
      if (url.protocol !== "http:" && url.protocol !== "https:") break;
      if (url.origin !== origin) await assertPublicUrl(url.href, t);
    }
  } catch (e: any) {
    return e.status === 400 ? page(e.message, 400) : page(t("visual.err.unreachable", { origin, error: e.cause?.code ?? e.message }), 502);
  }
  if (!(res.headers.get("content-type") ?? "").includes("text/html")) return page(t("visual.err.notHtml", { path: url.pathname }), 415);
  const html = (await res.text()).slice(0, MAX_HTML);
  const cleaned = html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<base\b[^>]*>/gi, "")
    .replace(/<meta[^>]+http-equiv=["']?refresh[^>]*>/gi, "");
  const final = url;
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
    const url = checkPreviewUrl((await ctx.request.json()).previewUrl, site.t);
    if (url) await assertPublicUrl(url, site.t);
    savePreviewUrl(site, url);
    return { previewUrl: await previewUrl(site) };
  });
