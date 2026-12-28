/**
 * Site templates. Every Astro project under `apps/` is a template, with no
 * registry to keep in sync. "Create from a template" pushes its files to a
 * new GitHub repository as a single commit.
 */

import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import type { Octokit } from "@octokit/rest";
import { editAstroConfig, readAstroConfig } from "./configedit";
import { dropGeoPages, hasDraftLocations, writeLocationPages } from "./geo";
import { HttpError } from "./github";
import { applyI18nKit } from "./i18nkit";
import { postRules } from "./seo/skilltext";
import { adaptToBusiness, suggestPlaces, type Business } from "./sitecopy";
import { hasSubServices } from "./servicemenu";
import { aiEnabled } from "./ai";
import type { GeoPagesChoice } from "./areas";
import { COMPONENT_PATH, componentSource, ensureSite } from "@/plugins/comments/lib/comments";
import { EDIT_COMPONENT_PATH, editLoaderSource } from "./editloader";
import { setPlugin } from "./plugins";
import { createPercent, type CreateStep } from "./createprogress";
import { hasPalette, paletteCss, type Palette } from "./palette";
import { putPhotos, type Uploads } from "./sitephotos";
import { isSiteOwned, MANIFEST, SKIP, templateVersion, trackedFiles, type Manifest } from "./templateupdate";

export { dropGeoPages };

const ROOT = join(process.cwd(), "apps");
const run = promisify(execFile);

/**
 * `lang`: the language the template is written in, the default locale to offer.
 * `languages`: the locales a multilingual template has content for (its astro.config `i18n.locales`); null: any language.
 */
export type Template = { id: string; name: string; suggested: string; thumbnail: string | null; lang: string | null; languages: string[] | null; geoPages: boolean; subServices: boolean; /** Its colours can be picked (palette.ts). */ palette: boolean; /** For trying the CMS itself: never offered, its sites get a private repository. */ test: boolean };
export type TemplateI18n = { locales: string[]; defaultLocale: string; prefixDefaultLocale: boolean };

/** .astro files under src/, as repo-relative paths. */
const astroFiles = (dir: string, sub = "src"): string[] =>
  existsSync(join(dir, sub))
    ? readdirSync(join(dir, sub), { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? (SKIP.has(d.name) ? [] : astroFiles(dir, `${sub}/${d.name}`)) : d.name.endsWith(".astro") ? [`${sub}/${d.name}`] : [],
      )
    : [];

const templateLang = (dir: string) => {
  for (const file of astroFiles(dir)) {
    const lang = readFileSync(join(dir, file), "utf8").match(/<html[^>]*\slang=["']([\w-]+)["']/i)?.[1];
    if (lang) return lang.toLowerCase();
  }
  return null;
};

const configFile = (dir: string) => ["mjs", "ts", "js", "mts"].map((ext) => `astro.config.${ext}`).find((f) => existsSync(join(dir, f)));

/** The template's own i18n config, when it is written in several languages. */
const templateI18n = (dir: string) => {
  const config = configFile(dir);
  const i18n = config ? readAstroConfig(readFileSync(join(dir, config), "utf8")).i18n : null;
  return i18n?.locales.length ? i18n : null;
};

/**
 * Removes the content of languages the new site doesn't keep: `src/content/<collection>/<locale>/`
 * and `src/content/<collection>/<locale>.<ext>`.
 */
const pruneLocales = (dir: string, drop: string[]) => {
  const content = join(dir, "src", "content");
  if (!drop.length || !existsSync(content)) return;
  for (const collection of readdirSync(content, { withFileTypes: true }).filter((d) => d.isDirectory()))
    for (const entry of readdirSync(join(content, collection.name)))
      if (drop.includes(entry.replace(/\.[^.]+$/, ""))) rmSync(join(content, collection.name, entry), { recursive: true, force: true });
};

/** Sets Astro i18n in a copied template and adds the language kit (switcher, hreflang). */
export const localizeTemplate = (dir: string, i18n: TemplateI18n) => {
  const config = configFile(dir);
  if (!config) throw new HttpError("This template has no astro.config file.", 400);
  const own = templateI18n(dir);
  // A multilingual template has a page for every language it keeps, so it needs no fallback.
  writeFileSync(join(dir, config), editAstroConfig(readFileSync(join(dir, config), "utf8"), { i18n, fallbackToDefault: !own }));
  if (own) pruneLocales(dir, own.locales.filter((l) => !i18n.locales.includes(l)));
  const files = new Map(astroFiles(dir).map((f) => [f, readFileSync(join(dir, f), "utf8")]));
  for (const [path, text] of applyI18nKit(files).changes) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
};

const isAstroDir = (dir: string) => Boolean(configFile(dir));

const isTest = (dir: string) => {
  try {
    return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).gitupcms?.test === true;
  } catch {
    return false;
  }
};

export const listTemplates = (): Template[] => {
  if (!existsSync(ROOT)) return [];
  return readdirSync(ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && isAstroDir(join(ROOT, d.name)))
    .map((d) => {
      const i18n = templateI18n(join(ROOT, d.name));
      return {
        id: d.name,
        // The folder name is the title: README headings in client starters name the client, not the template.
        name: d.name.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        suggested: `${d.name.replace(/^site-template-|-starter$/g, "")}-site`,
        thumbnail: existsSync(join(process.cwd(), "public", "templates", `${d.name}.png`)) ? `/templates/${d.name}.png` : null,
        lang: i18n?.defaultLocale || templateLang(join(ROOT, d.name)),
        languages: i18n?.locales ?? null,
        geoPages: existsSync(join(ROOT, d.name, "src/content/locations")),
        subServices: hasSubServices(join(ROOT, d.name)),
        palette: hasPalette(d.name),
        test: isTest(join(ROOT, d.name)),
      };
    });
};

/** Stages a copied template in a new git repo and lists what git would commit (honouring its .gitignore): path → blob sha. */
const stagedFiles = async (dir: string) => {
  if (!existsSync(join(dir, ".git"))) await run("git", ["init", "-q"], { cwd: dir });
  await run("git", ["add", "-A"], { cwd: dir });
  const { stdout } = await run("git", ["ls-files", "-s", "-z"], { cwd: dir, maxBuffer: 16 * 1024 * 1024 });
  // "<mode> <sha> <stage>\t<path>"
  return new Map(stdout.split("\0").filter(Boolean).map((line) => [line.slice(line.indexOf("\t") + 1), line.split(" ")[1]] as [string, string]));
};

/**
 * A template's current files as a site made from it would get them (localized to `i18n`),
 * leaving out the site's own content and media.
 */
export const templateFiles = async (id: string, i18n: TemplateI18n | null) => {
  const template = listTemplates().find((t) => t.id === id);
  if (!template) throw new HttpError("Template not found.", 404);
  const dir = mkdtempSync(join(tmpdir(), "gitupcms-template-"));
  try {
    cpSync(join(ROOT, id), dir, { recursive: true, filter: (src) => !SKIP.has(basename(src)) });
    if (i18n) localizeTemplate(dir, i18n);
    const files = new Map<string, { hash: string; content: Buffer }>();
    for (const [path, hash] of await stagedFiles(dir)) if (!isSiteOwned(path)) files.set(path, { hash, content: readFileSync(join(dir, path)) });
    return { template, version: templateVersion(join(ROOT, id)), files };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

export const validRepoName = (name: unknown): name is string => typeof name === "string" && /^[A-Za-z0-9._-]{1,100}$/.test(name) && !/^\.+$/.test(name);

/** Creates `owner/name` and pushes the template files as its first commit; `onProgress` gets 0–100 and the step. */
export const createFromTemplate = async (
  octokit: Octokit,
  params: { template: string; owner: string; name: string; login: string; token: string; i18n?: TemplateI18n | null; settings?: Record<string, string>; business?: Business; email?: string; geoPages?: GeoPagesChoice; palette?: Palette | null; uploads?: Uploads },
  onProgress?: (percent: number, step: CreateStep) => void,
) => {
  const template = listTemplates().find((t) => t.id === params.template);
  if (!template) throw new HttpError("Template not found.", 404);
  if (!validRepoName(params.name)) throw new HttpError("Use letters, numbers, dots, dashes or underscores.", 400);
  const missing = template.languages && params.i18n?.locales.filter((l) => !template.languages!.includes(l));
  if (missing?.length) throw new HttpError(`This template has no content in ${missing.join(", ")}.`, 400);

  onProgress?.(createPercent("repo"), "repo");
  // Public like Pages CMS template copies (free GitHub Pages needs it).
  const { data: repo } = await (params.owner === params.login
    ? octokit.repos.createForAuthenticatedUser({ name: params.name, private: template.test })
    : octokit.repos.createInOrg({ org: params.owner, name: params.name, private: template.test })
  ).catch((error: any) => {
    if (error.status === 422) throw new HttpError(`A repository named "${params.name}" already exists.`, 409);
    throw error;
  });

  // One git push instead of a blob API call per file: templates hold hundreds of images and GitHub limits content-creating API calls.
  const dir = mkdtempSync(join(tmpdir(), "gitupcms-template-"));
  let notes: string[] = [];
  try {
    onProgress?.(createPercent("copy"), "copy");
    cpSync(join(ROOT, template.id), dir, { recursive: true, filter: (src) => !SKIP.has(basename(src)) });
    if (params.i18n) localizeTemplate(dir, params.i18n);
    // Off deletes the folder; on keeps the samples; a place list replaces them with draft pages.
    let geoPages = params.geoPages;
    if (geoPages === false || geoPages === undefined) dropGeoPages(dir, false);
    else if (typeof geoPages === "object") {
      let places = geoPages.places;
      // Maps can leave the list empty: the AI names five places near the address first.
      if (!places.length && params.business && aiEnabled()) {
        try {
          const parent = geoPages.parent;
          places = (await suggestPlaces(params.business, geoPages)).map((name) => (parent ? { name, parent } : { name }));
        } catch (e: any) {
          notes.push(`location places: ${e.message}`);
        }
      }
      geoPages = { ...geoPages, places };
      if (places.length) writeLocationPages(dir, geoPages);
    }
    // A business's own details (Google Maps) over the template's placeholders.
    const settings = join(dir, "src", "content", "settings", "site.json");
    if (params.settings && existsSync(settings)) {
      const current = JSON.parse(readFileSync(settings, "utf8"));
      for (const [key, value] of Object.entries(params.settings)) if (typeof current[key] === "string") current[key] = value;
      writeFileSync(settings, `${JSON.stringify(current, null, 2)}\n`);
    }
    // ...and the texts written for its field, with its own Google reviews.
    if (params.business) notes = [...notes, ...(await adaptToBusiness(dir, params.i18n?.locales ?? [template.lang ?? "en"], params.business, typeof geoPages === "object" ? geoPages : undefined, (done, total) => onProgress?.(createPercent("writing", done, total), "writing"), { defaultLocale: params.i18n?.defaultLocale ?? template.lang ?? "en", rebuild: true, postRules: postRules() }))];
    if (params.palette && template.palette) writeFileSync(join(dir, "src", "styles", "palette.css"), paletteCss(template.id, params.palette));
    // Its own photos and logo, and stock photos of its field in place of the template's: the texts are ready, so they tell what to look for.
    if (params.business) {
      onProgress?.(createPercent("photos"), "photos");
      const locale = params.i18n?.defaultLocale ?? template.lang ?? "en";
      notes.push(...(await putPhotos(dir, locale, params.business, params.uploads ?? { photos: [] }, (done, total) => onProgress?.(createPercent("photos", done, total), "photos")).catch((e: any) => [`photos: ${e.message}`])));
    }
    // A plain template dialog never writes location text: say what is left to do. AI failures note themselves.
    if (hasDraftLocations(dir) && !notes.some((note) => note.startsWith("Location pages are drafts") || note.startsWith("location pages (")))
      notes.push("Location pages are drafts: write their text, then set draft to false");
    // Comments are on from the start: the blog posts already carry the widget, here it gets this site's key.
    if (existsSync(join(dir, COMPONENT_PATH))) {
      const site = ensureSite(repo.owner.login, repo.name, { domain: "", notifyEmail: params.email ?? "" });
      writeFileSync(join(dir, COMPONENT_PATH), componentSource(site.key));
      setPlugin(repo.owner.login, repo.name, "comments", true);
    }
    if (existsSync(join(dir, EDIT_COMPONENT_PATH))) writeFileSync(join(dir, EDIT_COMPONENT_PATH), editLoaderSource());
    onProgress?.(createPercent("upload"), "upload");
    const auth = Buffer.from(`x-access-token:${params.token}`).toString("base64");
    const env = {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
      // The token goes in through env, so it never shows in the process list or a git error message.
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.extraHeader",
      GIT_CONFIG_VALUE_0: `Authorization: Basic ${auth}`,
    };
    const git = (...args: string[]) =>
      run("git", ["-c", "user.name=Gitupcms", "-c", "user.email=gitupcms@users.noreply.github.com", ...args], { cwd: dir, env, maxBuffer: 16 * 1024 * 1024 });
    await git("init", "-q", "-b", "main");
    // What the template wrote, so a later template version updates only the files the site never edited.
    const manifest: Manifest = { template: template.id, version: templateVersion(join(ROOT, template.id)), i18n: params.i18n ?? null, files: trackedFiles(await stagedFiles(dir)) };
    mkdirSync(dirname(join(dir, MANIFEST)), { recursive: true });
    writeFileSync(join(dir, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
    await git("add", "-A"); // Also honours the template's own .gitignore.
    await git("commit", "-q", "-m", `Create site from the ${template.name} template (via Gitupcms)`);
    await git("push", "-q", `https://github.com/${repo.full_name}.git`, "main");
  } catch (error: any) {
    throw new HttpError(`The repository was created but copying the template failed: ${String(error.stderr ?? error.message).trim()}`, 502);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return { owner: repo.owner.login, repo: repo.name, branch: "main", notes };
};
