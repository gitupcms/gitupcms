import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { parseGeoPages } from "@/lib/areas";
import { getGithubToken } from "@/lib/auth";
import { devPreview, devPreviewEnabled, devPreviewStatus } from "@/lib/devserver";
import { createOctokit, HttpError } from "@/lib/github";
import { checkLocale } from "@/lib/i18nkit";
import type { Site } from "@/lib/site";
import { createFromTemplate, type TemplateI18n } from "@/lib/templates";
import { endCreateProgress, getCreateProgress, setCreateProgress, validProgressId } from "@/lib/createprogress";
import type { Business } from "@/lib/sitecopy";
import { planOf, upgradeMessage } from "@/lib/plans";
import { addSite, listSites } from "@/lib/workspaces";
import { cleanPalette } from "@/lib/palette";
import type { Uploads } from "@/lib/sitephotos";

const MAX_UPLOAD = 6 * 1024 * 1024;
/** The chat's last card: a logo and up to 10 photos as data URLs. What is in them is checked where they are read (sharp). */
const parseUploads = (v: any): Uploads => {
  const bytes = (x: unknown) => {
    const data = typeof x === "string" ? /^data:image\/[\w.+-]+;base64,([A-Za-z0-9+/=]+)$/.exec(x)?.[1] : undefined;
    if (!data || data.length > MAX_UPLOAD * 1.4) throw new HttpError("Upload pictures up to 6 MB each.", 400);
    return Buffer.from(data, "base64");
  };
  return { ...(v?.logo && { logo: bytes(v.logo) }), photos: Array.isArray(v?.photos) ? v.photos.slice(0, 10).map(bytes) : [] };
};

/** Languages picked for the new site (one keeps a multilingual template in that language); null leaves the template as it is. */
const parseI18n = (v: any): TemplateI18n | null => {
  if (!v || !Array.isArray(v.locales) || !v.locales.length) return null;
  const locales = v.locales.map((l: unknown) => {
    const r = checkLocale(String(l));
    if (r.error) throw new HttpError(r.error, 400);
    return r.code!;
  });
  if (new Set(locales).size !== locales.length) throw new HttpError("A language is listed twice.", 400);
  const defaultLocale = checkLocale(String(v.defaultLocale)).code;
  if (!defaultLocale || !locales.includes(defaultLocale)) throw new HttpError("Pick the default language from the list.", 400);
  return { locales, defaultLocale, prefixDefaultLocale: Boolean(v.prefixDefaultLocale) };
};

/** Service name → its sub-services (the chat's sub-services card): plain text, capped; undefined when there are none. */
const subServices = (v: unknown): Record<string, string[]> | undefined => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const out = Object.fromEntries(
    Object.entries(v)
      .slice(0, 30)
      .map(([name, list]) => [name.slice(0, 100).trim(), Array.isArray(list) ? [...new Set(list.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 100).trim()).filter(Boolean))].slice(0, 12) : []] as const)
      .filter(([name, list]) => name && list.length),
  );
  return Object.keys(out).length ? out : undefined;
};

/** A Google Maps business (the Maps wizard) or one its owner typed in (manual): plain text, capped, at most 5 reviews. */
const parseBusiness = (v: any): Business | undefined => {
  if (!v || typeof v !== "object") return undefined;
  const text = (x: unknown, max = 300) => (typeof x === "string" ? x.slice(0, max) : "");
  const reviews = Array.isArray(v.userReviews) ? v.userReviews.slice(0, 5) : [];
  return {
    name: text(v.title),
    category: text(v.category),
    address: text(v.address),
    rating: text(v.rating, 10),
    reviews: text(v.reviews, 10),
    categories: Array.isArray(v.categories) ? v.categories.slice(0, 12).map((c: unknown) => text(c, 80)).filter(Boolean) : [],
    services: Array.isArray(v.services) ? v.services.slice(0, 30).map((c: unknown) => text(c, 100)).filter(Boolean) : [],
    description: text(v.description, 1000),
    userReviews: reviews.map((r: any) => ({ rating: Math.min(5, Math.max(1, Math.round(Number(r?.rating) || 0))), when: text(r?.when, 60), text: text(r?.text, 1500) })).filter((r: any) => r.text),
    ...(v.manual === true && { manual: true }),
    ...(subServices(v.subServices) && { subServices: subServices(v.subServices) }),
  };
};

/** Create a repository from a template: { template, owner, name, i18n?, progressId? } (progressId: GET ?progress= shows how far it is). */
export const POST: APIRoute = ({ request, locals }) =>
  json(async () => {
    const token = getGithubToken(locals.user!.id);
    if (!token) throw new HttpError("No GitHub token for this account. Sign in again.", 401);
    const plan = planOf(locals.user!.id);
    if (listSites(locals.user!.id).length >= plan.sites) throw new HttpError(`The ${plan.name} plan covers ${plan.sites} site. ${upgradeMessage("Another site", "solo")}`, 402);
    const body = await request.json();
    const i18n = parseI18n(body.i18n);
    const geoPages = parseGeoPages(body.geoPages);
    if ("error" in geoPages) throw new HttpError(geoPages.error, 400);
    const uploads = parseUploads(body.uploads);
    const octokit = createOctokit(token);
    const { data: me } = await octokit.users.getAuthenticated();
    // Only text values: they replace the template's placeholder business details.
    const settings = body.settings && typeof body.settings === "object" ? Object.fromEntries(Object.entries(body.settings).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, (v as string).slice(0, 500)])) : undefined;
    const user = locals.user!.id;
    const progressId = validProgressId(body.progressId) ? body.progressId : null;
    const onProgress = progressId ? (percent: number, step: Parameters<typeof setCreateProgress>[3]) => setCreateProgress(user, progressId, percent, step) : undefined;
    const created = await createFromTemplate(
      octokit,
      { template: String(body.template), owner: String(body.owner || me.login), name: body.name, login: me.login, token, i18n, settings, business: parseBusiness(body.business), email: me.email ?? undefined, geoPages: geoPages.value, palette: cleanPalette(body.palette), uploads },
      onProgress,
    ).finally(() => progressId && endCreateProgress(user, progressId));
    addSite(locals.user!.id, created.owner, created.repo);
    // Many sites at once (Google Maps) skip the preview: each one installs a whole site.
    if (body.preview === false) return { ...created, preview: false };
    // Download and install now, so the AI Editor opens on a running site; the dialog polls GET for progress.
    // devPreview only reads owner, repo, branch and octokit before the site has a tree.
    const preview = devPreviewEnabled();
    if (preview) devPreview({ ...created, octokit } as unknown as Site);
    return { ...created, preview };
  });

/** Progress of the new site's preview start: ?owner=&repo=&branch=, or of a create still running: ?progress=<id>. Never starts one. */
export const GET: APIRoute = ({ url, locals }) =>
  json(async () => {
    if (!locals.user || !getGithubToken(locals.user.id)) throw new HttpError("Not signed in.", 401);
    const progress = url.searchParams.get("progress");
    if (progress !== null) return getCreateProgress(locals.user.id, progress);
    const [owner, repo, branch] = ["owner", "repo", "branch"].map((k) => url.searchParams.get(k) ?? "");
    const status = devPreviewStatus({ owner, repo, branch });
    return status && "step" in status && status.step ? { ...status, step: locals.t(status.step) } : status;
  });
