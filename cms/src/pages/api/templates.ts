import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { getGithubToken } from "@/lib/auth";
import { devPreview, devPreviewEnabled, devPreviewStatus } from "@/lib/devserver";
import { createOctokit, HttpError } from "@/lib/github";
import { checkLocale } from "@/lib/i18nkit";
import type { Site } from "@/lib/site";
import { createFromTemplate, type TemplateI18n } from "@/lib/templates";
import { planOf, upgradeMessage } from "@/lib/plans";
import { addSite, listSites } from "@/lib/workspaces";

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

/** Create a repository from a template: { template, owner, name, i18n? }. */
export const POST: APIRoute = ({ request, locals }) =>
  json(async () => {
    const token = getGithubToken(locals.user!.id);
    if (!token) throw new HttpError("No GitHub token for this account. Sign in again.", 401);
    const plan = planOf(locals.user!.id);
    if (listSites(locals.user!.id).length >= plan.sites) throw new HttpError(`The ${plan.name} plan covers ${plan.sites} site. ${upgradeMessage("Another site", "solo")}`, 402);
    const body = await request.json();
    const i18n = parseI18n(body.i18n);
    const octokit = createOctokit(token);
    const { data: me } = await octokit.users.getAuthenticated();
    // Only text values: they replace the template's placeholder business details.
    const settings = body.settings && typeof body.settings === "object" ? Object.fromEntries(Object.entries(body.settings).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, (v as string).slice(0, 500)])) : undefined;
    const created = await createFromTemplate(octokit, { template: String(body.template), owner: String(body.owner || me.login), name: body.name, login: me.login, token, i18n, settings });
    addSite(locals.user!.id, created.owner, created.repo);
    // Many sites at once (Google Maps) skip the preview: each one installs a whole site.
    if (body.preview === false) return { ...created, preview: false };
    // Download and install now, so the AI Editor opens on a running site; the dialog polls GET for progress.
    // devPreview only reads owner, repo, branch and octokit before the site has a tree.
    const preview = devPreviewEnabled();
    if (preview) devPreview({ ...created, octokit } as unknown as Site);
    return { ...created, preview };
  });

/** Progress of the new site's preview start: ?owner=&repo=&branch=. Never starts one. */
export const GET: APIRoute = ({ url, locals }) =>
  json(async () => {
    if (!locals.user || !getGithubToken(locals.user.id)) throw new HttpError("Not signed in.", 401);
    const [owner, repo, branch] = ["owner", "repo", "branch"].map((k) => url.searchParams.get(k) ?? "");
    return devPreviewStatus({ owner, repo, branch });
  });
