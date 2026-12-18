import type { APIRoute } from "astro";
import { bundledLanguages, codeToHtml } from "shiki";
import { json, safeRelativePath } from "@/lib/api";
import { HttpError, readBlobs } from "@/lib/github";
import { loadSite } from "@/lib/site";

const MAX_VIEW = 512 * 1024;
const MAX_HIGHLIGHT = 200 * 1024;
const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|ico)$/i;
const ALIAS: Record<string, string> = { mjs: "js", cjs: "js", mts: "ts", cts: "ts", yml: "yaml", mdoc: "md", lock: "json", gitignore: "ini", env: "ini" };

/** ?path= -> one repo file for the code view, highlighted on the server (light and dark colors). */
export const GET: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    const path = safeRelativePath(ctx.url.searchParams.get("path"));
    const entry = site.tree.entries.find((e) => e.path === path && e.type === "blob");
    if (!entry) throw new HttpError(site.t("visual.err.fileNotFound"), 404);
    if (IMAGE.test(path) || (entry.size ?? 0) > MAX_VIEW) return { path, size: entry.size ?? 0, html: null };

    const text = (await readBlobs(site.octokit, site.owner, site.repo, [entry])).get(path) ?? "";
    const ext = path.split(".").pop()!.toLowerCase();
    const lang = ALIAS[ext] ?? ext;
    const html =
      text.length <= MAX_HIGHLIGHT
        ? await codeToHtml(text, { lang: lang in bundledLanguages ? lang : "text", themes: { light: "github-light", dark: "github-dark" }, defaultColor: false })
        : `<pre class="shiki"><code>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").split("\n").map((l) => `<span class="line">${l}</span>`).join("\n")}</code></pre>`;
    return { path, size: entry.size ?? 0, html, lines: text.split("\n").length };
  });
