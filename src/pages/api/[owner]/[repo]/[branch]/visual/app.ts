import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { checkStatus, tryUrl } from "@/lib/appcheck";
import { prepareSiteApp } from "@/lib/appcloud";
import { APP_FILE } from "@/lib/app";
import { IYZICO_URLS, isSecret, saveSecret } from "@/lib/appsecrets";
import { CLOUDFLARE_APP_SCOPES, cloudflareToken } from "@/lib/cftoken";
import { HttpError } from "@/lib/github";
import { enterUrl, livePreviewEnabled } from "@/lib/previewproxy";
import { loadSite, requireAdmin, requireEditor } from "@/lib/site";
import { deployedUrl } from "@/lib/visual";

/** The app's checks: how far they are. `?open=/path` opens that page of the copy that passed them, to try by hand. */
export const GET: APIRoute = async (ctx) => {
  const open = ctx.url.searchParams.get("open");
  if (open == null) return json(async () => checkStatus(await loadSite(ctx)));
  try {
    const site = await loadSite(ctx);
    requireEditor(site);
    const base = tryUrl(site);
    if (!base) return new Response(site.t("app.err.notPassed"), { status: 404 });
    const path = open.replace(/^[/\\]*/, "/");
    // Its own subdomain where there is one: members of the test copy sign in there, so it needs its own cookies.
    const location = livePreviewEnabled() ? enterUrl(`${site.owner}/${site.repo}/${site.branch}/try`, base, path, true) : base + path;
    return new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store" } });
  } catch (e: any) {
    return new Response(e.message, { status: e.status ?? 500 });
  }
};

/** { secrets: { IYZICO_API_KEY: "…", … } } -> saved encrypted and, once the app is live, sent to its Worker. Empty values change nothing. */
export const PUT: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireAdmin(site);
    const { secrets } = await ctx.request.json();
    const entries = Object.entries(secrets ?? {}).map(([name, value]) => [name, typeof value === "string" ? value.trim() : ""] as const).filter(([, value]) => value);
    for (const [name, value] of entries) {
      const wrong = !isSecret(name) || value.length > 300 || /[\r\n]/.test(value) || (name === "IYZICO_URL" && !IYZICO_URLS.includes(value)) || (name === "MAIL_FROM" && !/^([^<>@]+ <[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/.test(value));
      if (wrong) throw new HttpError(site.t("app.err.value", { name: String(name).slice(0, 40) }), 400);
    }
    for (const [name, value] of entries) if (isSecret(name)) saveSecret(site, name, value);
    const token = site.sha(APP_FILE) && (await deployedUrl(site)) ? await cloudflareToken(ctx.locals.user!.id, CLOUDFLARE_APP_SCOPES) : null;
    if (token) await prepareSiteApp(site, token);
    return { live: Boolean(token) };
  });
