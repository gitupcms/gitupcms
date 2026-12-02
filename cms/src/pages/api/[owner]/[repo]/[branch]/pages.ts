import type { APIRoute } from "astro";
import seoComponent from "../../../../../../apps/astro-tailwind-business-starter/src/components/gitupcms/PageSeo.astro?raw";
import codeComponent from "../../../../../../apps/astro-tailwind-business-starter/src/components/gitupcms/PageCode.astro?raw";
import settingsLib from "../../../../../../apps/astro-tailwind-business-starter/src/components/gitupcms/page-settings.ts?raw";
import seoIntegration from "../../../../../../apps/astro-tailwind-business-starter/src/components/gitupcms/seo.mjs?raw";
import publishWorkflow from "../../../../../../apps/astro-tailwind-business-starter/.github/workflows/gitupcms-publish.yml?raw";
import sitemapFilter from "../../../../../../apps/astro-tailwind-business-starter/src/components/gitupcms/sitemap-filter.mjs?raw";
import { json } from "@/lib/api";
import { commitFiles, HttpError, readBlobs } from "@/lib/github";
import { blobSha, readJson, sitePaths } from "@/lib/manage";
import { isPage } from "@/lib/menulinks";
import { cleanSettings, PAGE_SETTINGS, PUBLISH_WORKFLOW, routePattern, setupChanges } from "@/lib/pagesettings";
import { commitForReview, reviewMode } from "@/lib/review";
import { loadSite, requireEditor } from "@/lib/site";
import { newPageSource } from "@/lib/blocks";
import { errorText } from "@/lib/i18n";
import { syncDevPreview } from "@/lib/devserver";

const base64 = (text: string) => Buffer.from(text).toString("base64");

/**
 * { route, sha, value }: saves one page's settings in src/content/page-settings.json (empty settings remove the page).
 * { create: { name, slug, from } }: a new .astro page next to `from`, with its layout and an empty body.
 * { setup: true }: opens a pull request that adds page settings to a site that didn't start from the starter.
 */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    const paths = await sitePaths(site);

    if (body.create) {
      const { name, slug, from } = body.create as Record<string, unknown>;
      const title = String(name ?? "").trim().slice(0, 200);
      if (typeof slug !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/.test(slug) || slug.length > 100) throw new HttpError("The URL may only use a-z, 0-9, - and /.", 400);
      // A static .astro page (a language folder or parameter is fine): a dynamic one makes its pages from data.
      if (typeof from !== "string" || !site.sha(from) || !/^src\/pages\/(.+\/)?[^/[\]]+\.astro$/.test(from)) throw new HttpError("Pick a page to start from.", 400);
      const path = `${from.replace(/[^/]+$/, "")}${slug}.astro`;
      if (site.tree.entries.some((e) => e.type === "blob" && isPage(e.path) && routePattern(e.path, paths) === routePattern(path, paths))) throw new HttpError("A page with this URL already exists.", 409);
      let text;
      try {
        text = newPageSource((await readBlobs(site.octokit, site.owner, site.repo, site.tree.entries.filter((e) => e.path === from))).get(from) ?? "");
      } catch (e: any) {
        throw new HttpError(errorText(site.t, e), 400);
      }
      const changes = [{ path, content: base64(text) }];
      // The page name, where the site has page settings.
      if (title && site.sha(PAGE_SETTINGS)) {
        const current = (await readJson(site, PAGE_SETTINGS)).value;
        const all = { ...(current && typeof current === "object" && !Array.isArray(current) ? current : {}), [routePattern(path, paths)]: { title } };
        changes.push({ path: PAGE_SETTINGS, content: base64(`${JSON.stringify(all, null, 2)}\n`) });
      }
      const message = `Add page ${routePattern(path, paths)} (via Gitupcms)`;
      const commit = (branch: string) => commitFiles(site.octokit, { owner: site.owner, repo: site.repo, branch, author: site.author, message, changes });
      const review = reviewMode(site) ? await commitForReview(site, "new-page", message, commit) : (await commit(site.branch), await syncDevPreview(site, true), null);
      return { path, review };
    }

    if (body.setup) {
      // The files setupChanges edits: content and Astro config, and every .astro file that may hold <head>.
      const wanted = site.tree.entries.filter(
        (e) => e.type === "blob" && (e.path === PAGE_SETTINGS || e.path === PUBLISH_WORKFLOW || /^(astro\.config\.(m?[jt]s|cjs)|src\/content(\.config|\/config)\.m?[jt]s)$/.test(e.path) || (/^src\/(?!pages\/).*\.astro$/.test(e.path) && (e.size ?? 0) <= 256 * 1024)),
      );
      const texts = await readBlobs(site.octokit, site.owner, site.repo, wanted);
      let changes;
      try {
        changes = setupChanges(new Map(wanted.map((e) => [e.path, texts.get(e.path) ?? ""])), { "PageSeo.astro": seoComponent, "PageCode.astro": codeComponent, "page-settings.ts": settingsLib, "seo.mjs": seoIntegration, [PUBLISH_WORKFLOW]: publishWorkflow, "sitemap-filter.mjs": sitemapFilter });
      } catch (e: any) {
        throw new HttpError(`Could not set up page settings: ${e.message}`, 400);
      }
      const message = "Set up page settings (via Gitupcms)";
      // Code changes always go through a pull request: the layout edits need a look.
      const review = await commitForReview(site, "page-settings", message, (branch) =>
        commitFiles(site.octokit, { owner: site.owner, repo: site.repo, branch, author: site.author, message, changes: [...changes].map(([path, text]) => ({ path, content: base64(text) })) }),
      );
      return { review, files: [...changes.keys()] };
    }

    const route = String(body.route ?? "");
    if (!site.tree.entries.some((e) => e.type === "blob" && isPage(e.path) && routePattern(e.path, paths) === route)) throw new HttpError("Unknown page.", 400);
    if ((body.sha ?? null) !== (site.sha(PAGE_SETTINGS) ?? null)) throw new HttpError(`${PAGE_SETTINGS} changed on GitHub since you opened it. Reload and try again.`, 409);
    let value;
    try {
      value = cleanSettings(body.value);
    } catch (e: any) {
      throw new HttpError(e.message, 400);
    }
    const current = (await readJson(site, PAGE_SETTINGS)).value;
    const all = { ...(current && typeof current === "object" && !Array.isArray(current) ? current : {}) };
    if (Object.keys(value).length) all[route] = value;
    else delete all[route];
    const text = `${JSON.stringify(all, null, 2)}\n`;
    const message = `Update page settings of ${route} (via Gitupcms)`;
    const commit = (branch: string) => commitFiles(site.octokit, { owner: site.owner, repo: site.repo, branch, author: site.author, message, changes: [{ path: PAGE_SETTINGS, content: base64(text) }] });
    const review = reviewMode(site) ? await commitForReview(site, "page-settings", message, commit) : (await commit(site.branch), null);
    return { review, sha: review ? (site.sha(PAGE_SETTINGS) ?? null) : blobSha(text), value };
  });
