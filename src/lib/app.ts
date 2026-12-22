/**
 * Apps the AI writes into a site (courses, bookings, members …): the kit's files, the settings a site needs to run
 * server pages on Cloudflare, and which changes have to pass the checks (app-kit/check.mjs) before they are published.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { TextError } from "./i18n.ts";

export const APP_KIT = join(process.cwd(), "app-kit");
export const APP_FILE = "src/server/app.json";
export const MIGRATIONS = "src/server/migrations/";
export const SEED = "src/server/seed.sql";

const filesOf = (dir: string) =>
  new Map(
    (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }) : [])
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name))
      .map((f) => [relative(dir, f).replaceAll("\\", "/"), readFileSync(f, "utf8")] as const),
  );

/** src/… files every app site has, as this Gitupcms version ships them. */
export const kitFiles = () => filesOf(join(APP_KIT, "kit", "src"));
const kitPaths = new Set([...kitFiles().keys()].map((p) => `src/${p}`));
export const isKitFile = (path: string) => kitPaths.has(path) || path.startsWith("src/server/kit/") || path.startsWith("src/middleware");

export type Recipe = { name: string; about: string; files: Map<string, string> };
/** Working examples the AI may start from and change freely. */
export const recipes = (): Recipe[] =>
  readdirSync(join(APP_KIT, "recipes"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => basename(f, ".md"))
    .map((name) => ({ name, about: readFileSync(join(APP_KIT, "recipes", `${name}.md`), "utf8").trim(), files: filesOf(join(APP_KIT, "recipes", name)) }));
export const guide = () => readFileSync(join(APP_KIT, "GUIDE.md"), "utf8");

/** Files that can change what an app does. Content, images and styles are published without the checks. */
export const isCode = (path: string) => /\.(astro|[cm]?[jt]sx?|svelte|vue|sql)$/.test(path) || path === APP_FILE;

/** One fingerprint for "this code on top of that code": a pass only counts for exactly what was checked. */
export const codeHash = (entries: { path: string; sha: string }[], changes: { path: string; content: string }[]) => {
  const hash = createHash("sha256");
  const changed = new Map(changes.filter((c) => isCode(c.path)).map((c) => [c.path, c.content]));
  const base = entries.filter((e) => (isCode(e.path) || /^(package\.json|astro\.config\..+)$/.test(e.path)) && !changed.has(e.path)).map((e) => `${e.path} ${e.sha}`);
  for (const line of [...base, ...[...changed].map(([p, c]) => `${p} ${createHash("sha256").update(c).digest("hex")}`)].sort()) hash.update(`${line}\n`);
  return hash.digest("hex");
};

const PACKAGES = { "@astrojs/cloudflare": "^14.4.11", "better-auth": "^1.7.31", wrangler: "^4.176.2" };
const ASTRO = "^7.5.2";

/** package.json with what an app needs, or the same text when nothing is missing. */
export const appPackages = (text: string) => {
  const json = JSON.parse(text);
  const deps = { ...json.dependencies };
  const [, major, minor] = /(\d+)\.(\d+)/.exec(deps.astro ?? json.devDependencies?.astro ?? "") ?? [];
  if (Number(major) !== 7) throw new TextError("app.err.astro");
  const add = Object.fromEntries(Object.entries(PACKAGES).filter(([name]) => !deps[name]));
  if (Number(minor) < 4) add.astro = ASTRO;
  if (!Object.keys(add).length) return text;
  json.dependencies = Object.fromEntries(Object.entries({ ...deps, ...add }).sort(([a], [b]) => (a < b ? -1 : 1)));
  if (add.astro) delete json.devDependencies?.astro;
  return `${JSON.stringify(json, null, 2)}\n`;
};

/** astro.config with the Cloudflare adapter. The kit's middleware does the origin check, so iyzico can post back. */
export const appAstroConfig = (text: string) => {
  if (text.includes("@astrojs/cloudflare")) return text;
  const start = /defineConfig\(\s*\{/;
  if (!start.test(text) || /^\s*(adapter|security|session)\s*:/m.test(text) || /output\s*:\s*["']server/.test(text)) throw new TextError("app.err.config");
  // astro-icon without a list puts whole icon sets in the Worker.
  const icons = /from\s+["']astro-icon["']/.test(text) && /\bicon\(\s*\)/.test(text);
  if (icons) text = `import { usedIcons } from "./src/server/kit/icons.mjs";\n${text.replace(/\bicon\(\s*\)/, "icon({ include: usedIcons() })")}`;
  return `import cloudflare from "@astrojs/cloudflare";\n${text.replace(start, (m) => `${m}\n  adapter: cloudflare({ imageService: "compile" }),\n  session: false,\n  // src/middleware.ts checks the origin itself; iyzico has to be able to post back.\n  security: { checkOrigin: false },`)}`;
};

/** wrangler.jsonc for an app. `ids` are set once its database (and storage) exist on Cloudflare. */
export const appWrangler = (name: string, ids?: { database: string; bucket: string | null }) => {
  const config = JSON.parse(readFileSync(join(APP_KIT, "kit", "wrangler.jsonc"), "utf8").replace(/^\s*\/\/.*$/gm, ""));
  config.name = name;
  Object.assign(config.d1_databases[0], { database_name: `${name}-db`, database_id: ids?.database ?? "local" });
  if (ids && !ids.bucket) delete config.r2_buckets;
  else config.r2_buckets[0].bucket_name = ids?.bucket ?? `${name}-files`;
  return `${JSON.stringify(config, null, 2)}\n`;
};

/** The migrations Cloudflare's database has not run yet, in order. */
export const pendingMigrations = (files: Map<string, string>, applied: string[]) =>
  [...files]
    .filter(([path]) => path.startsWith(MIGRATIONS) && path.endsWith(".sql"))
    .map(([path, sql]) => ({ name: path.slice(MIGRATIONS.length), sql }))
    .filter((m) => !applied.includes(m.name))
    .sort((a, b) => (a.name < b.name ? -1 : 1));

export type AppInfo = { routes: { path: string; access: string }[]; panel: { path: string; label: string }[] };
/** What app.json says, for people: bad parts are left out. */
export const appInfo = (text: string | null | undefined): AppInfo => {
  let json: any = null;
  try {
    json = JSON.parse(text ?? "");
  } catch {}
  const list = (v: unknown) => (Array.isArray(v) ? v : []).filter((r) => r && typeof r === "object" && typeof r.path === "string" && /^\/(?![/\\])/.test(r.path));
  return {
    routes: list(json?.routes).map((r) => ({ path: r.path, access: ["public", "user", "paid", "owner"].includes(r.access) ? r.access : "?" })),
    panel: list(json?.panel).map((p) => ({ path: p.path, label: String(p.label ?? p.path).slice(0, 60) })),
  };
};

/** Tables a migration creates, for the "what changes" list. */
export const newTables = (sql: string) => [...sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?["'`[]?(\w+)/gi)].map((m) => m[1]);
