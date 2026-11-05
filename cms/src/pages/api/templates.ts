import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { getGithubToken } from "@/lib/auth";
import { createOctokit, HttpError } from "@/lib/github";
import { checkLocale } from "@/lib/i18nkit";
import { createFromTemplate, type TemplateI18n } from "@/lib/templates";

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
    const body = await request.json();
    const i18n = parseI18n(body.i18n);
    const octokit = createOctokit(token);
    const { data: me } = await octokit.users.getAuthenticated();
    return createFromTemplate(octokit, { template: String(body.template), owner: String(body.owner || me.login), name: body.name, login: me.login, token, i18n });
  });
