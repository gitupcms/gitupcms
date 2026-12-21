/**
 * Per-request repository context: token, tree and the detected content schema.
 */

import type { AstroGlobal, APIContext } from "astro";
import { entryLocales } from "./entrylocale.ts";
import { getGithubToken } from "./auth";
import { collectionFiles, detectSite, entryId, extensionOf, formatFor, isAstroProject, readDataEntries, type Collection, type Field, type SiteSchema, type TreeEntry } from "./detect";
import { createOctokit, getTree, HttpError, readBlob, readBlobs } from "./github";
import { hasTailwind4 } from "./editorjs";
import { parse } from "./serialization";
import { aiEnabled } from "./ai";
import { addSite, listSites, memberAccess, type Role } from "./workspaces";
import { planOf, upgradeMessage } from "./plans";
import { getSiteConfig } from "./siteconfig";

type Ctx = Pick<AstroGlobal | APIContext, "locals" | "params">;

// Detection result per tree sha: the same tree always yields the same schema.
const schemaCache = new Map<string, { astro: boolean; schema: SiteSchema }>();

type User = NonNullable<App.Locals["user"]>;

/**
 * The GitHub token to use for a repo: a workspace membership that reaches it
 * (the owner's token, with the member's role), else the user's own.
 */
export const repoAccess = (user: User | null, owner: string, repo: string): { token: string; member: { workspaceId: string; role: Role } | null } => {
  if (!user) throw new HttpError("Not signed in.", 401);
  const membership = memberAccess(user.id, owner, repo);
  if (membership) return { token: membership.token, member: { workspaceId: membership.workspaceId, role: membership.role } };
  const own = getGithubToken(user.id);
  if (!own) throw new HttpError(`You don't have access to "${owner}/${repo}".`, 403);
  return { token: own, member: null };
};

export const loadSite = async (ctx: Ctx) => {
  const { owner, repo, branch } = ctx.params as { owner: string; repo: string; branch: string };
  const user = ctx.locals.user!;
  const access = repoAccess(ctx.locals.user, owner, repo);

  const octokit = createOctokit(access.token);
  const workspaceId = access.member?.workspaceId ?? user.id;
  const plan = planOf(workspaceId);
  // Every commit, branch and PR goes through this octokit, so one hook keeps a plan without publishing read-only.
  if (!plan.publish)
    octokit.hook.before("request", (options) => {
      const read = options.method === "GET" || (options.url === "/graphql" && !/^\s*mutation\b/.test(String(options.query ?? "")));
      if (!read) throw new HttpError(upgradeMessage("Saving and publishing", "solo"), 402);
    });
  let tree: Awaited<ReturnType<typeof getTree>>;
  let info: Awaited<ReturnType<typeof octokit.repos.get>>["data"];
  try {
    [tree, { data: info }] = await Promise.all([getTree(octokit, owner, repo, branch), octokit.repos.get({ owner, repo })]);
  } catch (error: any) {
    if (error.status === 404 || error.status === 409) throw new HttpError(`"${owner}/${repo}" or branch "${branch}" not found.`, 404);
    throw error;
  }

  const byPath = new Map(tree.entries.map((e) => [e.path, e]));
  const readFile = async (path: string) => {
    const entry = byPath.get(path);
    return entry?.type === "blob" ? readBlob(octokit, owner, repo, entry) : null;
  };

  let detected = schemaCache.get(tree.sha);
  if (!detected) {
    const astro = await isAstroProject(tree.entries, readFile);
    const schema = astro ? await detectSite(tree.entries, readFile, parse) : { configPath: null, collections: [], media: [] };
    detected = { astro, schema };
    schemaCache.set(tree.sha, detected);
  }

  // Media libraries set up in Configure site replace the detected folder.
  const config = getSiteConfig(owner, repo);
  const repoLibraries = config.libraries.filter((l) => l.source === "repo");
  const labelled = detected.schema.collections.map((c) => (config.labels[c.name]?.label ? { ...c, label: config.labels[c.name].label! } : c));
  const schema: SiteSchema = repoLibraries.length
    ? {
        ...detected.schema,
        collections: labelled,
        media: repoLibraries
          .sort((a, b) => Number(b.key === config.defaultLibrary) - Number(a.key === config.defaultLibrary))
          .map((l) => ({ name: l.key, label: l.name, input: l.path, output: l.path.startsWith("public/") ? l.path.slice("public".length) : l.path, link: l.link, base: l.base, maxSizeMb: l.maxSizeMb, types: l.types })),
      }
    : { ...detected.schema, collections: labelled };

  const getCollection = (name: string) => {
    const collection = schema.collections.find((c) => c.name === name);
    if (!collection) throw new HttpError(`Collection "${name}" not found.`, 404);
    return collection;
  };

  /** Lists entries with parsed data, newest first when a date field exists. */
  const listEntries = async (collection: Collection) => {
    const files = collectionFiles(tree.entries, collection);
    const texts = await readBlobs(octokit, owner, repo, files);
    const dateField = collection.fields.find((f) => f.type === "date")?.name;
    const entries = files.map((file) => {
      let data: Record<string, any> = {};
      let error: string | null = null;
      try {
        data = parse(texts.get(file.path) ?? "", formatOf(collection, file.path));
      } catch (e: any) {
        error = e.message;
      }
      return { path: file.path, slug: file.path.slice(collection.path.length + 1), sha: file.sha, data, error };
    });
    if (dateField) entries.sort((a, b) => String(b.data[dateField] ?? "").localeCompare(String(a.data[dateField] ?? "")));
    return entries;
  };

  const getEntry = async (collection: Collection, slug: string) => {
    const path = `${collection.path}/${slug}`;
    const entry = byPath.get(path);
    if (!entry || entry.type !== "blob" || !collectionFiles([entry], collection).length) throw new HttpError(`Entry "${slug}" not found.`, 404);
    const text = (await readBlob(octokit, owner, repo, entry)) ?? "";
    const data = parse(text, formatOf(collection, path));
    return { path, slug, sha: entry.sha, data: collection.data ? readDataEntries(collection, data) : data };
  };

  // Includes subfolders; dotfiles like .gitkeep are skipped.
  const mediaFiles = (input: string): TreeEntry[] =>
    tree.entries.filter((e) => e.type === "blob" && e.path.startsWith(`${input}/`) && !e.path.slice(input.length + 1).split("/").some((s) => s.startsWith(".")));

  let homepage: string | null = null;
  try {
    homepage = info.homepage ? new URL(/^https?:\/\//.test(info.homepage) ? info.homepage : `https://${info.homepage}`).hostname : null;
  } catch {}

  const push = Boolean(info.permissions?.push || info.permissions?.admin);
  // Repos you can push to join your workspace, so you can share them with members.
  if (!access.member && push) {
    const sites = listSites(user.id);
    const known = sites.some((s) => s.owner.toLowerCase() === info.owner.login.toLowerCase() && s.repo.toLowerCase() === info.name.toLowerCase());
    if (!known && sites.length >= plan.sites) throw new HttpError(`The ${plan.name} plan covers ${plan.sites} site. ${upgradeMessage("Another site", "solo")}`, 402);
    addSite(user.id, info.owner.login, info.name);
  }
  const role = access.member?.role;

  return {
    owner,
    repo,
    branch,
    ownerId: String(info.owner.id),
    repoId: String(info.id),
    user,
    t: ctx.locals.t,
    octokit,
    /** Shown in the site switcher: the repo's website domain, else its name. */
    name: homepage ?? info.name,
    /** The site's public URL from the repo settings, if set. */
    homepage: homepage ? `https://${homepage}` : null,
    member: access.member,
    /** The workspace's plan (everything allowed when plans are off). */
    plan,
    /** Admin pages (actions, configuration): push access with your own account, or a workspace admin. */
    canAdmin: role ? role === "admin" : push,
    canEdit: role !== "viewer",
    /** Approves changes waiting for review (Configure site → Publishing). */
    canReview: role ? role === "admin" || role === "reviewer" : push,
    /** Members commit with the owner's token, so the commit author records who made the change. */
    author: access.member ? { name: user.name || user.email, email: user.email } : undefined,
    tree,
    isAstro: detected.astro,
    schema,
    config,
    getCollection,
    listEntries,
    getEntry,
    mediaFiles,
    sha: (path: string) => byPath.get(path)?.sha,
  };
};

export type Site = Awaited<ReturnType<typeof loadSite>>;

// Folders can mix formats (e.g. md + json), so each file is parsed by its own extension.
const formatOf = (_collection: Collection, path: string) => formatFor(extensionOf(path));

export const requireAdmin = (site: Site) => {
  if (!site.canAdmin) throw new HttpError(site.t("site.err.admin"), 403);
};

export const requireEditor = (site: Site) => {
  if (!site.canEdit) throw new HttpError(site.t("site.err.readOnly"), 403);
};

/** For pages: returns the site, or a plain error response for known errors. */
export const loadSitePage = async (ctx: Ctx) => {
  try {
    return await loadSite(ctx);
  } catch (error) {
    if (error instanceof HttpError) return new Response(error.message, { status: error.status });
    throw error;
  }
};

/** Props for the EntryForm island. Reference options are Astro entry ids (path without extension). */
/** The form for a site data file: its one entry, or the list of entries. */
export const formCollection = (collection: Collection): Collection =>
  collection.data && !collection.data.single
    ? { ...collection, fields: [{ name: "entries", type: "list", required: true, of: { name: "entry", type: "object", fields: collection.fields } } satisfies Field], primary: "" }
    : collection;

export const editorProps = (site: Site, collection: Collection, entry: Awaited<ReturnType<Site["getEntry"]>> | null) => {
  const base = `/${site.owner}/${site.repo}/${encodeURIComponent(site.branch)}`;
  const referenced = new Set<string>();
  const walk = (fields: Collection["fields"]) =>
    fields.forEach((f) => {
      if (f.type === "reference" && f.collection) referenced.add(f.collection);
      if (f.of) walk([f.of]);
      if (f.fields) walk(f.fields);
    });
  walk(collection.fields);

  const references: Record<string, string[]> = {};
  for (const name of referenced) {
    const target = site.schema.collections.find((c) => c.name === name);
    if (target) references[name] = collectionFiles(site.tree.entries, target).map((f) => entryId(f.path.slice(target.path.length + 1)));
  }

  const media = site.schema.media[0];
  return {
    api: `/api${base}`,
    listUrl: `${base}/collection/${collection.name}`,
    siteUrl: site.homepage,
    ai: aiEnabled() && site.canEdit,
    editUrl: `${base}/collection/${collection.name}/edit`,
    collection: formCollection(collection),
    entry: entry && { slug: entry.slug, sha: entry.sha, data: entry.data },
    references,
    media: media ? { input: media.input, link: media.link, base: media.base, files: site.mediaFiles(media.input).map((f) => f.path) } : null,
    libraries: pickerLibraries(site),
    locales: entry ? [] : entryLocales(site.tree.entries, collection.path),
  };
};

/** Every library for the image picker, the default first. */
export const pickerLibraries = (site: Site) =>
  [
    ...site.schema.media.map((m) => ({ key: m.name, name: m.label ?? m.name, kind: "repo" as const, input: m.input, link: m.link, base: m.base, files: site.mediaFiles(m.input).map((f) => f.path) })),
    ...site.config.libraries.filter((l) => l.source !== "repo").map((l) => ({ key: l.key, name: l.name, kind: l.source === "url" ? ("url" as const) : ("bucket" as const), base: l.base })),
  ].sort((x, y) => Number(y.key === site.config.defaultLibrary) - Number(x.key === site.config.defaultLibrary));

/** The site is built with Tailwind 4. */
export const usesTailwind = async (site: Site) => {
  const pkg = site.tree.entries.find((e) => e.type === "blob" && e.path === "package.json");
  return hasTailwind4(pkg && (await readBlob(site.octokit, site.owner, site.repo, pkg).catch(() => null)));
};

/** First theme file under src/ that emits JSON-LD, or null. Blobs are cached by sha, so only the first load reads them. */
export const structuredDataFile = async (site: Site) => {
  const files = site.tree.entries.filter(
    (e) => e.type === "blob" && /^src\/(?!content\/).*\.(astro|tsx?|jsx?|mjs)$/.test(e.path) && (e.size ?? 0) <= 256 * 1024,
  );
  const texts = await readBlobs(site.octokit, site.owner, site.repo, files);
  return files.find((f) => /application\/ld\+json|schema-dts|["']@context["']\s*:/.test(texts.get(f.path) ?? ""))?.path ?? null;
};
