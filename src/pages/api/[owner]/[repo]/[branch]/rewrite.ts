import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { aiEnabled } from "@/lib/ai";
import { readAstroConfig } from "@/lib/configedit";
import { commitFiles, HttpError, readBlobs } from "@/lib/github";
import { astroConfig } from "@/lib/manage";
import { ensureBranch } from "@/lib/review";
import { changedFiles, isRewritable, mergeSettings, parseRewrite, placeBusiness, rewriteBranch, SETTINGS, siteLocales } from "@/lib/rewrite";
import { postRules, siteSkills } from "@/lib/seo/skilltext";
import { adaptToBusiness } from "@/lib/sitecopy";
import { loadSite, requireAdmin, type Site } from "@/lib/site";
import type { Place } from "@/lib/place";

type Result = { pull: string; number: number; branch: string; notes: string[] };
type Job = { site: string; state: "running"; progress: number } | { site: string; state: "done"; result: Result } | { site: string; state: "failed"; error: string };

// The AI rewrite takes minutes, longer than a request may stay open: it runs here and the page polls GET ?job=.
// shortcut: jobs live in memory, so a server restart loses a running one (its branch stays without a pull request); move to the db if that bites.
const jobs = new Map<string, Job>();
const siteKey = (site: Site) => `${site.owner}/${site.repo}/${site.branch}`.toLowerCase();

/** Every file in `dir`, by its repository path. */
const readDir = (dir: string) =>
  new Map(
    (readdirSync(dir, { recursive: true }) as string[])
      .filter((p) => statSync(join(dir, p)).isFile())
      .map((p) => [p.split("\\").join("/"), readFileSync(join(dir, p), "utf8")]),
  );

/** `progress` gets 0–100: reading the site, then the AI calls (most of the time), then the commit. */
const rewrite = async (site: Site, place: Place, country: string, progress: (percent: number) => void): Promise<Result> => {
  const entries = site.tree.entries.filter((e) => e.type === "blob" && isRewritable(e.path));
  const before = await readBlobs(site.octokit, site.owner, site.repo, entries);
  const locales = siteLocales(readAstroConfig((await astroConfig(site)).source ?? "").i18n?.locales, entries.map((e) => e.path));
  const dir = mkdtempSync(join(tmpdir(), "gitupcms-rewrite-"));
  try {
    for (const [path, text] of before) {
      if (text == null) continue;
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), path === SETTINGS ? settingsText(text, place, country) : text);
    }
    progress(5);
    const notes = await adaptToBusiness(dir, locales, { ...placeBusiness(place), keepReviews: true }, undefined, (done, total) => progress(5 + Math.round((85 * done) / (total || 1))), { postRules: postRules(await siteSkills(site)) });
    const after = readDir(dir);
    const changed = changedFiles(before, after);
    if (!changed.length) throw new HttpError(notes[0] ?? "Nothing on the site changed.", 400);
    const branch = rewriteBranch(place.title);
    const title = `Rewrite the site for ${place.title} (via Gitupcms)`;
    progress(92);
    await ensureBranch(site, branch);
    await commitFiles(site.octokit, { owner: site.owner, repo: site.repo, branch, message: title, author: site.author, changes: changed.map((path) => ({ path, content: Buffer.from(after.get(path)!).toString("base64") })) });
    const body = [
      `The site's texts, service pages and blog posts rewritten for **${place.title}** (${place.category || place.services?.join(", ")}). Check them in the preview before you merge.`,
      `### Changed\n${changed.map((p) => `- \`${p}\``).join("\n")}`,
      notes.length && `### Kept as they were\n${notes.map((n) => `- ${n}`).join("\n")}`,
    ]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, 60000); // GitHub caps a pull request body at 65536 characters.
    const { data: pr } = await site.octokit.pulls.create({ owner: site.owner, repo: site.repo, head: branch, base: site.branch, title, body });
    return { pull: pr.html_url, number: pr.number, branch, notes };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const settingsText = (text: string, place: Place, country: string) => {
  try {
    const current = JSON.parse(text);
    const merged = mergeSettings(current, place, country);
    // Unchanged details leave the file's own formatting alone.
    return JSON.stringify(merged) === JSON.stringify(current) ? text : `${JSON.stringify(merged, null, 2)}\n`;
  } catch {
    return text; // A broken settings file stays as it is.
  }
};

/** `?job=<id>` → `{ state: "running", progress }`, `{ state: "done", pull, number, branch, notes }` or `{ state: "failed", error }`. */
export const GET: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireAdmin(site);
    const job = jobs.get(ctx.url.searchParams.get("job") ?? "");
    if (!job || job.site !== siteKey(site)) throw new HttpError("No such rewrite.", 404);
    return job.state === "done" ? { state: job.state, ...job.result } : job;
  });

/** `{ business: ManualBusiness, country? }` → `{ job }`: rewrites the site for the business on a new branch with a pull request, never on the site branch. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireAdmin(site);
    const parsed = parseRewrite(await ctx.request.json().catch(() => null));
    if ("error" in parsed) throw new HttpError(parsed.error, 400);
    if (!aiEnabled()) throw new HttpError("AI is not set up on this server, so the site can't be rewritten.", 503);
    const key = siteKey(site);
    // One rewrite per site at a time.
    const running = [...jobs].find(([, j]) => j.site === key && j.state === "running");
    if (running) return { job: running[0] };
    const id = randomUUID();
    const job: Job = { site: key, state: "running", progress: 0 };
    jobs.set(id, job);
    rewrite(site, parsed.place, parsed.country, (percent) => job.state === "running" && (job.progress = percent))
      .then(
        (result) => void jobs.set(id, { site: key, state: "done", result }),
        (e: any) => {
          if (!(e instanceof HttpError)) console.error(e);
          jobs.set(id, { site: key, state: "failed", error: e.message || "Something went wrong." });
        },
      )
      .finally(() => setTimeout(() => jobs.delete(id), 60 * 60_000).unref());
    return { job: id };
  });
