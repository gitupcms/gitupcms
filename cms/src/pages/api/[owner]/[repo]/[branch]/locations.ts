import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { randomUUID } from "node:crypto";
import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { aiEnabled } from "@/lib/ai";
import { CONTENT_CONFIGS, guessCountry, locationsBranch, restoreLocationFiles, siteBusiness, supportsLocations } from "@/lib/addlocations";
import { parseGeoPages, type GeoPages } from "@/lib/areas";
import { readAstroConfig } from "@/lib/configedit";
import { addLocationLocales, writeLocationPages } from "@/lib/geo";
import { commitFiles, HttpError, readBlobs } from "@/lib/github";
import { astroConfig } from "@/lib/manage";
import { ensureBranch } from "@/lib/review";
import { changedFiles, SETTINGS, siteLocales } from "@/lib/rewrite";
import { servicesOf } from "@/lib/servicemenu";
import { rewriteLocationEntries } from "@/lib/sitecopy";
import { loadSite, requireAdmin, type Site } from "@/lib/site";

type Result = { pull: string; number: number; branch: string; notes: string[]; added: number };
type Job = { site: string; state: "running"; progress: number } | { site: string; state: "done"; result: Result } | { site: string; state: "failed"; error: string };

// As the rewrite: the AI takes minutes, so the job runs here and the page polls GET ?job=.
// shortcut: jobs live in memory, so a server restart loses a running one (its branch stays without a pull request); move to the db if that bites.
const jobs = new Map<string, Job>();
const siteKey = (site: Site) => `${site.owner}/${site.repo}/${site.branch}`.toLowerCase();

/** The files the job reads and may change: location pages, menus, site texts, settings and service pages. */
const WANTED = /^src\/content\/(locations\/.+\.md|menus\/[^/]+\.json|site\/[^/]+\.json|settings\/site\.json|services\/.+\.mdx?)$/;
const UNSUPPORTED = "This site's template has no location pages: it needs a `locations` collection in its content config and a page route for it (src/pages/…/[locations]/).";

const parseJson = (text: string | null | undefined) => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

/** What the page and the Configure site banner need: whether the template can have location pages, how many it has, and the business. */
const siteInfo = async (site: Site) => {
  const paths = site.tree.entries.filter((e) => e.type === "blob").map((e) => e.path);
  const configEntry = site.tree.entries.find((e) => e.type === "blob" && CONTENT_CONFIGS.includes(e.path));
  const settingsEntry = site.tree.entries.find((e) => e.path === SETTINGS);
  const texts = await readBlobs(site.octokit, site.owner, site.repo, [configEntry, settingsEntry].filter((e): e is NonNullable<typeof e> => !!e));
  const i18n = readAstroConfig((await astroConfig(site)).source ?? "").i18n;
  const locales = siteLocales(i18n?.locales, paths);
  const defaultLocale = i18n?.defaultLocale ?? locales[0];
  const settings = parseJson(texts.get(SETTINGS));
  return {
    paths,
    locales,
    defaultLocale,
    supported: supportsLocations(paths, configEntry ? (texts.get(configEntry.path) ?? null) : null),
    pages: paths.filter((p) => p.startsWith(`src/content/locations/${defaultLocale}/`) && p.endsWith(".md")).length,
    country: guessCountry(settings, defaultLocale),
    address: typeof settings?.address === "string" ? settings.address : "",
  };
};

/** `progress` gets 0–100: reading the site, then the AI calls (most of the time), then the commit. */
const addLocations = async (site: Site, info: Awaited<ReturnType<typeof siteInfo>>, geo: GeoPages, progress: (percent: number) => void): Promise<Result> => {
  const before = await readBlobs(
    site.octokit,
    site.owner,
    site.repo,
    site.tree.entries.filter((e) => e.type === "blob" && WANTED.test(e.path)),
  );
  const dir = mkdtempSync(join(tmpdir(), "gitupcms-locations-"));
  try {
    for (const [path, text] of before) {
      if (text == null) continue;
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    progress(5);
    addLocationLocales(dir, info.locales);
    const written = writeLocationPages(dir, geo, { keep: true });
    if (!written.length) throw new HttpError("Every place you picked already has a location page.", 400);
    const notes: string[] = [];
    const byLocale = new Map<string, string[]>();
    for (const file of written) {
      const lang = relative(join(dir, "src/content/locations"), file).split(/[\\/]/)[0];
      byLocale.set(lang, [...(byLocale.get(lang) ?? []), file]);
    }
    if (!aiEnabled()) notes.push("AI is not configured, so the new location pages are drafts: write their text, then set draft to false");
    else {
      const business = siteBusiness(parseJson(before.get(SETTINGS)), parseJson(before.get(`src/content/site/${info.defaultLocale}.json`)), servicesOf(dir, info.defaultLocale).map((s) => s.title));
      // The new pages only, per locale in batches of 8 (as a new site's).
      const total = [...byLocale.values()].reduce((n, files) => n + Math.ceil(files.length / 8), 0);
      let done = 0;
      await Promise.all(
        [...byLocale].map(async ([lang, files]) => {
          for (let i = 0; i < files.length; i += 8)
            await rewriteLocationEntries(files.slice(i, i + 8), lang, business, geo)
              .catch((e) => notes.push(`location pages (${lang}): ${e.message}`))
              .finally(() => progress(5 + Math.round((85 * ++done) / total)));
        }),
      );
    }
    restoreLocationFiles(dir, info.locales);
    const paths = [...new Set([...before.keys(), ...written.map((f) => relative(dir, f).split("\\").join("/"))])];
    const after = new Map(paths.filter((p) => existsSync(join(dir, p))).map((p) => [p, readFileSync(join(dir, p), "utf8")]));
    const changed = changedFiles(before, after);
    const branch = locationsBranch();
    const added = Math.max(...[...byLocale.values()].map((files) => files.length));
    const title = `Add ${added} location page${added === 1 ? "" : "s"} (via Gitupcms)`;
    progress(92);
    await ensureBranch(site, branch);
    await commitFiles(site.octokit, { owner: site.owner, repo: site.repo, branch, message: title, author: site.author, changes: changed.map((path) => ({ path, content: Buffer.from(after.get(path)!).toString("base64") })) });
    const body = [
      `Location pages for ${geo.places.map((p) => p.name).slice(0, 20).join(", ")}${geo.places.length > 20 ? "…" : ""}, with the menu and footer links to them. Pages already on the site stay as they were. Check them in the preview before you merge.`,
      `### Changed\n${changed.map((p) => `- \`${p}\``).join("\n")}`,
      notes.length && `### Notes\n${notes.map((n) => `- ${n}`).join("\n")}`,
    ]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, 60000); // GitHub caps a pull request body at 65536 characters.
    const { data: pr } = await site.octokit.pulls.create({ owner: site.owner, repo: site.repo, head: branch, base: site.branch, title, body });
    return { pull: pr.html_url, number: pr.number, branch, notes: [...new Set(notes)], added };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

/** No query → `{ supported, pages, country, address }`; `?job=<id>` → `{ state: "running", progress }`, `{ state: "done", pull, number, branch, notes, added }` or `{ state: "failed", error }`. */
export const GET: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireAdmin(site);
    const id = ctx.url.searchParams.get("job");
    if (id === null) {
      const { supported, pages, country, address } = await siteInfo(site);
      return { supported, pages, country, address };
    }
    const job = jobs.get(id);
    if (!job || job.site !== siteKey(site)) throw new HttpError("No such job.", 404);
    return job.state === "done" ? { state: job.state, ...job.result } : job;
  });

/** `{ geoPages: { country, areaType, parent?, places } }` → `{ job }`: adds the location pages on a new branch with a pull request, never on the site branch. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireAdmin(site);
    const parsed = parseGeoPages((await ctx.request.json().catch(() => null))?.geoPages);
    if ("error" in parsed) throw new HttpError(parsed.error, 400);
    if (typeof parsed.value !== "object" || !parsed.value.places.length) throw new HttpError("Pick at least one place.", 400);
    const geo = parsed.value;
    const info = await siteInfo(site);
    if (!info.supported) throw new HttpError(UNSUPPORTED, 400);
    const key = siteKey(site);
    // One job per site at a time.
    const running = [...jobs].find(([, j]) => j.site === key && j.state === "running");
    if (running) return { job: running[0] };
    const id = randomUUID();
    const job: Job = { site: key, state: "running", progress: 0 };
    jobs.set(id, job);
    addLocations(site, info, geo, (percent) => job.state === "running" && (job.progress = percent))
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
