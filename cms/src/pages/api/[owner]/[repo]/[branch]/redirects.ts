import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { commitFiles, HttpError } from "@/lib/github";
import { astroConfig, blobSha, notFoundPage } from "@/lib/manage";
import { checkRedirects, editRedirects, pageRoutes, readRedirects, RedirectError } from "@/lib/redirects";
import { loadSite, requireAdmin } from "@/lib/site";

const NOT_FOUND_PAGE = `---
// Astro serves this page for every URL that has no page (https://docs.astro.build/en/basics/astro-pages/#custom-404-error-page).
---

<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <meta name="robots" content="noindex" />
    <title>Page not found</title>
  </head>
  <body>
    <main>
      <h1>Page not found</h1>
      <p>The page you are looking for does not exist or has moved.</p>
      <a href="/">Back to home</a>
    </main>
  </body>
</html>
`;

/** { sha, redirects } saves astro.config's redirects; { action: "create404" } adds a plain 404 page. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireAdmin(site);
    const { t } = ctx.locals;
    const body = await ctx.request.json();
    const repo = { owner: site.owner, repo: site.repo, branch: site.branch, author: site.author };
    if (body.action === "create404") {
      if (notFoundPage(site)) throw new HttpError(t("redirects.err.have404"), 409);
      await commitFiles(site.octokit, { ...repo, message: "Add a 404 page (via Gitupcms)", changes: [{ path: "src/pages/404.astro", content: Buffer.from(NOT_FOUND_PAGE).toString("base64") }] });
      return { path: "src/pages/404.astro" };
    }
    const { path, source } = await astroConfig(site);
    if (!path || source == null) throw new HttpError(t("redirects.err.noConfig"), 400);
    if ((body.sha ?? null) !== (site.sha(path) ?? null)) throw new HttpError(t("redirects.err.changed", { file: path }), 409);
    if (!readRedirects(source).editable) throw new HttpError(t("redirects.err.notEditable", { file: path }), 400);
    if (!Array.isArray(body.redirects) || body.redirects.length > 1000) throw new HttpError(t("redirects.err.invalid"), 400);
    let list;
    try {
      list = checkRedirects(body.redirects.map((r: any) => ({ from: String(r?.from ?? ""), to: String(r?.to ?? ""), status: Number(r?.status) })), /output:\s*["'`]server["'`]/.test(source) ? undefined : pageRoutes(site.tree.entries.filter((e) => e.type === "blob").map((e) => e.path)));
    } catch (e: any) {
      throw new HttpError(e instanceof RedirectError ? t(e.key, e.vars) : e.message, 400);
    }
    const next = editRedirects(source, list);
    await commitFiles(site.octokit, { ...repo, message: "Update redirects (via Gitupcms)", changes: [{ path, content: Buffer.from(next).toString("base64") }] });
    return { redirects: list, sha: blobSha(next) };
  });
