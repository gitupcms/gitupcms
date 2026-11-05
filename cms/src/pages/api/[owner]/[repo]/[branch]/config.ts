import type { APIRoute } from "astro";
import { json, safeRelativePath } from "@/lib/api";
import { editAstroConfig, editContentConfig, readAstroConfig, trackAstroSchemas, type CollectionSpec, type FieldSpec } from "@/lib/configedit";
import { ASTRO_CONFIGS, astroSchemaPath, collectionFiles, entryId, extensionOf, matchesPattern, parseContentConfig, simpleShape, zodToField, type FieldType } from "@/lib/detect";
import { commitFiles, HttpError, readBlob, readBlobs, type Change } from "@/lib/github";
import { applyI18nKit, detectLocales, KIT_DIR, supportsKit } from "@/lib/i18nkit";
import { listIntegrations } from "@/lib/integrations";
import { getSiteConfig, parseSiteConfig, saveSiteConfig } from "@/lib/siteconfig";
import { loadSite, requireAdmin, type Site } from "@/lib/site";

const NEW_CONFIG = "src/content.config.ts";
const TYPES: FieldType[] = ["string", "text", "number", "boolean", "date", "image", "select", "reference", "object", "list"];
const NAME = /^[A-Za-z][\w-]{0,63}$/;

/** The site's two Astro config files and what WuppyCMS can edit in them. */
const readConfig = async (site: Site) => {
  const contentPath = site.schema.configPath;
  const astroPath = ASTRO_CONFIGS.find((p) => site.sha(p)) ?? null;
  const blobs = site.tree.entries.filter((e) => e.path === contentPath || e.path === astroPath);
  const texts = await readBlobs(site.octokit, site.owner, site.repo, blobs);
  const contentSource = contentPath ? (texts.get(contentPath) ?? null) : null;
  const astroSource = astroPath ? (texts.get(astroPath) ?? null) : null;

  const astroSchemas = site.tree.entries.some((e) => e.path.startsWith(".astro/collections/"));
  const collections = (contentSource ? parseContentConfig(contentSource) : []).map((c) => {
    const shape = c.schemaSource ? simpleShape(c.schemaSource) : [];
    const kind = c.file ? "file" : c.base && c.pattern ? "glob" : "other";
    const detected = site.schema.collections.find((d) => d.name === c.name);
    const editable = kind !== "other" && !c.customParser && shape !== null && !Array.isArray(c.pattern);
    return {
      name: c.name,
      kind,
      base: c.base,
      pattern: c.pattern,
      file: c.file,
      part: c.part,
      single: c.single,
      reader: c.reader,
      editable,
      /** Why it is read-only, for the dialog. */
      reason: editable ? null : kind === "other" ? "Uses a custom or legacy loader." : c.customParser ? "Uses a custom parser." : Array.isArray(c.pattern) ? "Uses several glob patterns." : "Its schema is built in code (variables, extend, spreads).",
      /** Fields shown come from Astro's generated JSON Schema, not a guess from the source. */
      exact: !shape && !!site.sha(astroSchemaPath(c.name)),
      // Code-built schemas: what detection read (Astro's JSON Schema when committed), without the body and data ids.
      fields: (shape ? shape.map(([name, expr]): FieldSpec => ({ ...zodToField(name, expr), expr })) : (detected?.fields.filter((f) => f.type !== "markdown" && !(detected.data && !detected.data.single && f.name === "id")) ?? c.fields)) as FieldSpec[],
      /** Fields found in the entries, for Auto-detect. */
      detected: (detected?.fields ?? []).filter((f) => f.type !== "markdown" && f.name !== "id"),
      entries: detected && !detected.data ? collectionFiles(site.tree.entries, detected).length : null,
      /** First-level folders, to tell whether the collection is organized by locale. */
      folders: kind === "glob" ? [...new Set(site.tree.entries.filter((e) => e.type === "tree" && e.path.startsWith(`${c.base}/`) && !e.path.slice(c.base!.length + 1).includes("/")).map((e) => e.path.slice(c.base!.length + 1)))] : [],
    };
  });
  return { contentPath, astroPath, contentSource, astroSource, collections, astroSchemas };
};

const str = (v: unknown, what: string, re: RegExp) => {
  if (typeof v !== "string" || !re.test(v)) throw new HttpError(`Invalid ${what}: "${String(v)}".`, 400);
  return v;
};

/** Validates a field from the dialog; `expr` is only kept when it is the field's source as found in the file. */
const checkField = (f: any, originals: Set<string>, depth = 0): FieldSpec => {
  if (depth > 4) throw new HttpError("Fields are nested too deeply.", 400);
  const name = str(f?.name, "field name", /^[\w$:-]{1,64}$/);
  const type = TYPES.includes(f?.type) ? (f.type as FieldType) : (() => { throw new HttpError(`Invalid type for "${name}".`, 400); })();
  const field: FieldSpec = { name, type, required: Boolean(f?.required) };
  if (typeof f?.expr === "string" && originals.has(`${name}\u0000${f.expr}`)) {
    // A field edited in the dialog (type, required) is written fresh instead.
    const was = zodToField(name, f.expr);
    if (was.type === type && Boolean(was.required) === field.required) field.expr = f.expr;
  }
  if (type === "select") field.options = (Array.isArray(f.options) ? f.options : []).map(String).filter(Boolean);
  if (type === "select" && !field.options!.length) throw new HttpError(`"${name}" needs at least one option.`, 400);
  if (type === "reference") field.collection = str(f.collection, "referenced collection", NAME);
  if (type === "object") field.fields = (Array.isArray(f.fields) ? f.fields : []).map((s: any) => checkField(s, new Set(), depth + 1));
  if (type === "list") field.of = checkField({ name: "item", ...(f.of ?? { type: "string" }), required: true }, new Set(), depth + 1);
  if (f?.default !== undefined && f.default !== null && ["string", "number", "boolean"].includes(typeof f.default)) field.default = f.default;
  return field;
};

const checkSpec = (c: any, originals: Set<string>, current?: { file?: string; reader?: string }): CollectionSpec => {
  const name = str(c?.name, "collection name", NAME);
  const fields = c?.fields === null ? null : (Array.isArray(c?.fields) ? c.fields : []).map((f: any) => checkField(f, originals));
  if (fields && new Set(fields.map((f: FieldSpec) => f.name)).size !== fields.length) throw new HttpError(`"${name}" has two fields with the same name.`, 400);
  if (c?.kind === "glob") {
    const base = safeRelativePath(String(c.base ?? "").replace(/^\.\//, "").replace(/\/$/, ""));
    const pattern = str(c.pattern, "pattern", /^[\w*{},.\/\[\]^!-]+$/);
    if (pattern.includes("..")) throw new HttpError("Invalid pattern.", 400);
    return { name, kind: "glob", base, pattern, fields };
  }
  if (c?.kind === "file") {
    const file = safeRelativePath(String(c.file ?? "").replace(/^\.\//, ""));
    if (!["json", "yaml", "yml", "toml"].includes(extensionOf(file))) throw new HttpError("Site data files are .json, .yaml or .toml.", 400);
    const part = c.part ? str(c.part, "part", /^[\w-]{1,64}$/) : undefined;
    let single = c.single ? str(c.single, "entry id", /^[\w-]{1,64}$/) : undefined;
    // Only the parse call the site already uses (and imports) for this file.
    const reader = typeof c.reader === "string" && current?.reader === c.reader && current?.file === c.file ? c.reader : undefined;
    const json = extensionOf(file) === "json";
    if (part && !json && !reader) throw new HttpError(`Part of a file works with JSON. Give "${name}" its own .${extensionOf(file)} file instead: Astro reads it without a parser.`, 400);
    // Non-JSON single objects load with glob(), whose entry id is the file name.
    if (single && !part && !json && !reader) single = entryId(file.split("/").pop()!);
    return { name, kind: "file", file, part, single, reader, fields };
  }
  throw new HttpError(`"${name}" must use glob() or file().`, 400);
};

const workspaceOf = (site: Site) => site.member?.workspaceId ?? site.user.id;

/** Common sitemap places, plus robots.txt. shortcut: https only and no redirects, so it can't be pointed at internal hosts by a redirect. */
const discoverSitemap = async (siteUrl: string) => {
  const url = new URL(siteUrl);
  if (url.protocol !== "https:" || /^(localhost|[\d.]+|\[.*\])$|\.(local|internal)$/.test(url.hostname)) throw new HttpError("Enter a public https:// website URL.", 400);
  const get = (path: string) => fetch(new URL(path, url.origin), { redirect: "error", signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
  const robots = (await get("/robots.txt")) ?? "";
  const listed = robots.match(/^sitemap:\s*(\S+)/im)?.[1];
  for (const candidate of [listed, "/sitemap-index.xml", "/sitemap.xml", "/sitemap_index.xml"].filter(Boolean) as string[]) {
    const text = await get(candidate);
    if (text && /<(sitemapindex|urlset)\b/.test(text)) return new URL(candidate, url.origin).href;
  }
  return null;
};

/** Everything the Configure site dialog shows. ?discover=<site url> looks for its sitemap instead. */
const packageJson = (site: Site) => {
  const pkg = site.tree.entries.find((e) => e.path === "package.json");
  return pkg ? readBlob(site.octokit, site.owner, site.repo, pkg) : Promise.resolve(null);
};

export const GET: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireAdmin(site);
    const discover = ctx.url.searchParams.get("discover");
    if (discover) return { sitemap: await discoverSitemap(discover) };

    const config = await readConfig(site);
    const astro = config.astroSource ? readAstroConfig(config.astroSource) : { site: null, i18n: null };
    return {
      contentPath: config.contentPath ?? NEW_CONFIG,
      astroPath: config.astroPath,
      shas: { content: config.contentPath ? site.sha(config.contentPath) : null, astro: config.astroPath ? site.sha(config.astroPath) : null },
      site: astro.site,
      i18n: astro.i18n,
      /** Locale folders of a site without i18n config, offered when languages are turned on. */
      detectedI18n: astro.i18n ? null : detectLocales(site.tree.entries.map((e) => e.path)),
      collections: config.collections,
      astroSchemas: config.astroSchemas,
      /** The language kit (switcher + hreflang): installed already, and whether the site's Astro can run it. */
      i18nKit: { installed: !!site.sha(`${KIT_DIR}/LanguageSwitcher.astro`), supported: supportsKit(await packageJson(site)) },
      settings: getSiteConfig(site.owner, site.repo),
      detectedMedia: site.schema.media.map((m) => m.input),
      integrations: listIntegrations(workspaceOf(site)).map((i) => ({ key: i.key, name: i.name, provider: i.provider })),
      files: site.tree.entries.filter((e) => e.type === "blob" && /\.(json|ya?ml|toml)$/.test(e.path) && /^src\//.test(e.path)).map((e) => e.path),
      folders: site.tree.entries.filter((e) => e.type === "tree" && /^(src|public)\//.test(e.path) && !/(^|\/)(node_modules|\.)/.test(e.path)).map((e) => e.path),
    };
  });

/**
 * Saves: { shas, site?, i18n?, upsert?, remove?, localize?, settings? }. Astro changes are one commit
 * to content.config and astro.config; settings (sitemap, media, publishing) are stored here.
 * `localize`: collections whose entries move into a folder for the default locale, in the same commit.
 */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireAdmin(site);
    const body = await ctx.request.json();

    if (body.settings) {
      const integrations = listIntegrations(workspaceOf(site)).map((i) => i.key);
      saveSiteConfig(site.owner, site.repo, parseSiteConfig(body.settings, integrations));
    }

    const upsert: any[] = Array.isArray(body.upsert) ? body.upsert : [];
    const remove: string[] = (Array.isArray(body.remove) ? body.remove : []).map((n: unknown) => str(n, "collection name", NAME));
    const kit = body.i18nKit === true;
    const astroChange = body.site !== undefined || body.i18n !== undefined || kit;
    const localize: string[] = (Array.isArray(body.localize) ? body.localize : []).map((n: unknown) => str(n, "collection name", NAME));
    const schemas = body.astroSchemas === true;
    if (!upsert.length && !remove.length && !astroChange && !localize.length && !schemas) return { commit: null };
    const kitInstalled = !!site.sha(`${KIT_DIR}/LanguageSwitcher.astro`);

    const config = await readConfig(site);
    // Someone changed the files since the dialog opened: don't overwrite their work.
    const contentSha = config.contentPath ? site.sha(config.contentPath) : null;
    const astroSha = config.astroPath ? site.sha(config.astroPath) : null;
    if ((body.shas?.content ?? null) !== (contentSha ?? null) || (body.shas?.astro ?? null) !== (astroSha ?? null))
      throw new HttpError("The site's config files changed on GitHub since you opened this. Reload and try again.", 409);

    const changes: Change[] = [];
    if (upsert.length || remove.length) {
      const byName = new Map(config.collections.map((c) => [c.name, c]));
      const specs = upsert.map((c) => {
        const current = byName.get(c?.name);
        if (current && !current.editable) throw new HttpError(`"${current.name}" can't be edited here: ${current.reason}`, 400);
        const originals = new Set(current?.fields.flatMap((f) => (f.expr ? [`${f.name}\u0000${f.expr}`] : [])) ?? []);
        return checkSpec(c, originals, current);
      });
      if (new Set(specs.map((s) => s.name)).size !== specs.length) throw new HttpError("Two collections have the same name.", 400);
      const source = editContentConfig(config.contentSource, specs, remove);
      changes.push({ path: config.contentPath ?? NEW_CONFIG, content: Buffer.from(source).toString("base64") });
      // New site data gets an empty data file, so Astro (and the CMS) can load it.
      for (const s of specs) {
        if (s.kind !== "file" || site.sha(s.file)) continue;
        const empty = s.single || extensionOf(s.file) === "toml" ? {} : [];
        // JSON is valid YAML too; an empty TOML file is an empty table.
        const text = extensionOf(s.file) === "toml" ? "" : `${JSON.stringify(s.part ? { [s.part]: empty } : empty, null, 2)}\n`;
        changes.push({ path: s.file, content: Buffer.from(text).toString("base64") });
      }
    }
    if (astroChange) {
      if (!config.astroSource || !config.astroPath) throw new HttpError("This site has no astro.config file.", 400);
      let url: string | null | undefined = undefined;
      if (body.site !== undefined) {
        url = body.site ? String(body.site) : null;
        if (url && !/^https?:\/\/[^\s"'`]+$/.test(url)) throw new HttpError("The website URL must start with https://.", 400);
      }
      let i18n = body.i18n;
      if (i18n) {
        const locales = (Array.isArray(i18n.locales) ? i18n.locales : []).map((l: unknown) => str(l, "locale", /^[A-Za-z0-9][\w-]{0,31}$/));
        if (!locales.length || !locales.includes(i18n.defaultLocale)) throw new HttpError("Pick a default locale from the locales.", 400);
        i18n = { locales, defaultLocale: i18n.defaultLocale, prefixDefaultLocale: Boolean(i18n.prefixDefaultLocale) };
      }
      // With the kit, every locale falls back to the default one so the switcher never links to a 404.
      if (kit && i18n === undefined) i18n = readAstroConfig(config.astroSource).i18n;
      if (kit && !i18n) throw new HttpError("Turn on languages to add the language switcher.", 400);
      changes.push({ path: config.astroPath, content: Buffer.from(editAstroConfig(config.astroSource, { site: url, i18n, fallbackToDefault: kit || kitInstalled })).toString("base64") });
    }
    if (kit) {
      if (!supportsKit(await packageJson(site))) throw new HttpError("The language switcher needs Astro 5.7 or newer.", 400);
      // shortcut: the first 400 .astro files under src/; a site with more has its layouts among them in practice.
      const blobs = site.tree.entries.filter((e) => e.type === "blob" && e.path.startsWith("src/") && e.path.endsWith(".astro")).slice(0, 400);
      const texts = await readBlobs(site.octokit, site.owner, site.repo, blobs);
      const files = new Map([...texts].filter((e): e is [string, string] => e[1] != null));
      for (const [path, text] of applyI18nKit(files).changes) changes.push({ path, content: Buffer.from(text).toString("base64") });
    }
    if (localize.length) {
      const i18n = body.i18n ?? (config.astroSource ? readAstroConfig(config.astroSource).i18n : null);
      const locale = i18n?.defaultLocale;
      if (!locale) throw new HttpError("Turn on languages before moving content into locale folders.", 400);
      for (const name of localize) {
        const c = site.getCollection(name);
        if (c.data) throw new HttpError(`"${name}" is site data; it has no locale folders.`, 400);
        const pattern = upsert.find((u) => u?.name === name)?.pattern ?? c.pattern;
        for (const file of collectionFiles(site.tree.entries, c)) {
          const rel = file.path.slice(c.path.length + 1);
          // Already in a locale folder (any language).
          if (i18n.locales.includes(rel.split("/")[0]) && rel.includes("/")) continue;
          // Astro must still load the moved entries, e.g. "*.md" has to become "**/*.md" first.
          if (!matchesPattern(pattern, `${locale}/${rel}`)) throw new HttpError(`"${name}" only loads files in its top folder: use a "**/" pattern so entries in ${locale}/ load.`, 400);
          changes.push({ path: `${c.path}/${locale}/${rel}`, sha: file.sha }, { path: file.path, delete: true });
        }
      }
    }
    if (schemas) {
      const ignore = site.tree.entries.find((e) => e.path === ".gitignore");
      const before = ignore ? ((await readBlob(site.octokit, site.owner, site.repo, ignore)) ?? "") : "";
      const after = trackAstroSchemas(before);
      if (after !== before) changes.push({ path: ".gitignore", content: Buffer.from(after).toString("base64") });
    }
    if (!changes.length) return { commit: null };
    const commit = await commitFiles(site.octokit, {
      owner: site.owner,
      repo: site.repo,
      branch: site.branch,
      message: "Update site configuration (via WuppyCMS)",
      changes,
      author: site.author,
    });
    return { commit };
  });
