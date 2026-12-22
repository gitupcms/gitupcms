/**
 * Deploys a built static site (Astro's dist/) to Cloudflare Workers with static assets, through the API
 * (https://developers.cloudflare.com/workers/static-assets/direct-upload/), as the user's connected Cloudflare account.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { extensionOf } from "./detect.ts";
import { commitFiles, HttpError, readBlob, readBlobs, type Change } from "./github.ts";
import { EDIT_COMPONENT_PATH, editLoaderSource, ensureEditLoader } from "./editloader.ts";
import { needsRebrand, rebrandable, rebrandSite } from "./rebrand.ts";
import { MANIFEST } from "./templateupdate.ts";
import { TextError, type Key } from "./i18n.ts";
import { PNPM_VERSION, withPnpmEnvLock } from "./pnpmEnvLock.ts";
import type { Site } from "./site.ts";
import { gitTriggerUuid, saveGitTrigger } from "./visual.ts";

const API = "https://api.cloudflare.com/client/v4";
/** True when the OAuth scope list (comma-separated, as Better Auth stores it) has every required scope. */
export const hasScopes = (scope: string | null | undefined, required: string[]) => {
  const granted = new Set((scope ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  return required.every((s) => granted.has(s));
};
export type BuildState = "running" | "success" | "failed";
/** Maps Cloudflare's loosely documented build status/outcome values; unknown values count as still running. */
export const buildState = (...values: unknown[]): BuildState => {
  const text = values
    .filter((v) => typeof v === "string" || typeof v === "number")
    .map(String)
    .join(" ")
    .toLowerCase();
  if (/fail|error|cancel|unsuccess/.test(text)) return "failed";
  if (/success|succeed|deploy/.test(text)) return "success";
  return "running";
};

const logText = (value: unknown): string => {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(logText).filter(Boolean).join("\n");
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    for (const key of ["lines", "logs", "log", "output", "text", "message", "content", "result"]) {
      if (key in o) {
        const text = logText(o[key]);
        if (text) return text;
      }
    }
    try {
      return JSON.stringify(value);
    } catch {
      return "";
    }
  }
  return "";
};

/** Turns any Cloudflare logs response shape into plain text, redacts secrets and keeps the last 3000 characters. */
export const buildLogTail = (raw: unknown, hidden: string[] = []): string => {
  let text = logText(raw).replace(/\r\n?/g, "\n");
  for (const secret of hidden) if (secret) text = text.split(secret).join("[redacted]");
  return text.slice(-3000);
};
/** Workers deployed by Gitupcms carry this tag, so a deploy never overwrites a Worker of the same name made elsewhere. */
const TAG = "gitupcms";
export { PNPM_VERSION };

/**
 * Adds `packageManager` to a package.json without reformatting it: inserts the field right after the
 * opening brace. Returns null when the JSON is invalid or already has packageManager.
 */
export const addPackageManager = (text: string): string | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || "packageManager" in parsed) return null;
  const open = text.indexOf("{");
  if (open < 0) return null;
  const field = `"packageManager": "pnpm@${PNPM_VERSION}"`;
  return text.slice(0, open + 1) + "\n  " + field + "," + text.slice(open + 1);
};

const cf = async (token: string, path: string, init: RequestInit = {}) => {
  const res = await fetch(API + path, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(typeof init.body === "string" ? { "content-type": "application/json" } : {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) throw new HttpError(`Cloudflare: ${body?.errors?.map((e: { message: string }) => e.message).join("; ") || res.statusText}`, 502);
  return body.result;
};

/** A valid Worker name from the repo name. */
export const workerName = (repo: string) =>
  repo.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63).replace(/-+$/, "") || "site";

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  json: "application/json", xml: "application/xml", txt: "text/plain; charset=utf-8", webmanifest: "application/manifest+json", map: "application/json",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", pdf: "application/pdf", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", wasm: "application/wasm",
};

const filesIn = (dir: string, sub = ""): string[] =>
  readdirSync(join(dir, sub), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? filesIn(dir, `${sub}/${d.name}`) : d.isFile() ? [`${sub}/${d.name}`] : []));

/** The asset manifest Cloudflare expects: path -> 32 hex chars of sha256(base64 content + extension), as wrangler does. */
export const assetManifest = (dir: string, skip: string[] = []) => {
  const manifest: Record<string, { hash: string; size: number }> = {};
  for (const path of filesIn(dir).filter((p) => !skip.includes(p))) {
    const data = readFileSync(join(dir, path));
    manifest[path] = { hash: createHash("sha256").update(data.toString("base64") + extensionOf(path)).digest("hex").slice(0, 32), size: data.length };
  }
  return manifest;
};

/**
 * Astro writes a redirect (config `redirects`, or `/` to the default locale) as a small page with a meta refresh.
 * As `_redirects` rules they become real HTTP redirects: no "Redirecting from / to /en/" page for 2 seconds.
 */
export const redirectRules = (dir: string) =>
  filesIn(dir)
    .filter((path) => path.endsWith(".html"))
    .flatMap((path) => {
      const html = readFileSync(join(dir, path), "utf8");
      const to = html.length < 2048 && /<title>Redirecting to:/.test(html) ? /<meta http-equiv="refresh" content="\d+;url=([^"]+)"/.exec(html)?.[1] : undefined;
      if (!to) return [];
      const from = path.replace(/index\.html$/, "").replace(/\.html$/, "");
      // The locale redirect at / stays temporary, like Astro's own on a server; configured redirects are permanent.
      const status = from === "/" ? 302 : 301;
      return [`${from} ${to} ${status}`, ...(from.length > 1 && from.endsWith("/") ? [`${from.slice(0, -1)} ${to} ${status}`] : [])];
    });

// Assets are served before the Worker runs; it only sees requests no file matches.
const WORKER = "export default { fetch: (request, env) => env.ASSETS.fetch(request) };\n";

/** The compatibility date and flags the site was built with. */
const workerSettings = (server: string) => {
  const { compatibility_date, compatibility_flags } = JSON.parse(readFileSync(join(server, "wrangler.json"), "utf8"));
  return { compatibility_date, compatibility_flags };
};

/**
 * An app's place on Cloudflare: its D1 database (made on the first run) with the migrations it has not run yet, and its private
 * R2 bucket. R2 has to be switched on by the account's owner; without it `bucket` is null and only file uploads are off.
 */
export const prepareApp = async (token: string, name: string, pending: (applied: string[]) => { name: string; sql: string }[]) => {
  const account = await firstCloudflareAccount(token);
  const base = `/accounts/${account}`;
  const title = `${name}-db`;
  const found = ((await cf(token, `${base}/d1/database?name=${encodeURIComponent(title)}`)) as { uuid: string; name: string }[]).find((d) => d.name === title);
  const database = found?.uuid ?? ((await cf(token, `${base}/d1/database`, { method: "POST", body: JSON.stringify({ name: title }) })) as { uuid: string }).uuid;
  const query = (sql: string) => cf(token, `${base}/d1/database/${database}/query`, { method: "POST", body: JSON.stringify({ sql }) }) as Promise<{ results: any[] }[]>;
  // The same table `wrangler d1 migrations` keeps.
  await query("CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)");
  const applied = (await query("SELECT name FROM d1_migrations"))[0].results.map((r) => String(r.name));
  for (const m of pending(applied)) {
    // One request is one batch: a migration that fails leaves nothing behind.
    await query(`${m.sql.trim().replace(/;?$/, ";")}\nINSERT INTO d1_migrations (name) VALUES ('${m.name.replace(/'/g, "''")}');`).catch((e) => {
      throw new TextError("app.err.database", { error: `${m.name}: ${e.message}` });
    });
  }
  const files = `${name}-files`;
  const bucket = await cf(token, `${base}/r2/buckets/${files}`)
    .catch(() => cf(token, `${base}/r2/buckets`, { method: "POST", body: JSON.stringify({ name: files }) }))
    .then(() => files, () => null);
  return { account, database, bucket };
};

/** Sends an app's keys to its Worker; false when the Worker is not there yet (its first deploy brings them along). */
export const pushSecrets = async (token: string, account: string, name: string, secrets: Record<string, string>) => {
  if (!(await findWorkerTag(token, account, name)).tag) return false;
  for (const [key, text] of Object.entries(secrets)) await cf(token, `/accounts/${account}/workers/scripts/${name}/secrets`, { method: "PUT", body: JSON.stringify({ name: key, text, type: "secret_text" }) });
  return true;
};

export type Binding = { type: string; name: string } & Record<string, string>;

/** The modules of a built app: everything Astro wrote to dist/server, by its path there. */
export const workerModules = (server: string) =>
  filesIn(server)
    .map((p) => p.slice(1))
    .filter((p) => /\.m?js$/.test(p) && !p.split("/").some((s) => s.startsWith(".")));

/** Uploads `dist` as the Worker `name` and returns its workers.dev address. `bindings`: an app's database, files and keys. */
export const deployToWorkers = async (token: string, dist: string, name: string, step: (key: Key, vars?: Record<string, number>) => void, bindings?: Binding[]) => {
  const server = bindings && join(dist, "server");
  if (server) dist = join(dist, "client");
  if (server ? !existsSync(join(server, "entry.mjs")) : existsSync(join(dist, "_worker.js")) || existsSync(join(dist, "server")))
    throw new TextError("visual.err.cfServer");
  // shortcut: deploys to the first account the user granted; add an account picker if people connect several.
  const [account] = (await cf(token, "/accounts")) as { id: string }[];
  if (!account) throw new TextError("visual.err.cfAccount");
  const base = `/accounts/${account.id}/workers`;
  const { subdomain } = (await cf(token, `${base}/subdomain`).catch(() => ({}))) as { subdomain?: string };
  if (!subdomain) throw new TextError("visual.err.cfSubdomain");
  const existing = ((await cf(token, `${base}/scripts`)) as { id: string; tags: string[] | null }[]).find((s) => s.id === name);
  if (existing && !existing.tags?.includes(TAG))
    throw new TextError("visual.err.cfWorker", { name });

  // _headers and _redirects are routing rules on Workers, not files to serve.
  const rules = Object.fromEntries(["_headers", "_redirects"].filter((f) => existsSync(join(dist, f))).map((f) => [f, readFileSync(join(dist, f), "utf8")]));
  // The site's own rules first: the first match wins.
  const pages = redirectRules(dist).join("\n");
  if (pages) rules._redirects = [rules._redirects, pages].filter(Boolean).join("\n");
  const manifest = assetManifest(dist, ["/_headers", "/_redirects"]);
  const pathOf = new Map(Object.entries(manifest).map(([path, { hash }]) => [hash, path]));
  step("visual.step.cfCheck");
  const session = (await cf(token, `${base}/scripts/${name}/assets-upload-session`, { method: "POST", body: JSON.stringify({ manifest }) })) as { jwt: string; buckets: string[][] };
  // With nothing new to upload the session token is already the completion token.
  let jwt = session.jwt;
  for (const [i, bucket] of session.buckets.entries()) {
    step("visual.step.cfUpload", { i: i + 1, n: session.buckets.length });
    const form = new FormData();
    for (const hash of bucket) {
      const path = pathOf.get(hash)!;
      form.append(hash, new File([readFileSync(join(dist, path)).toString("base64")], hash, { type: TYPES[extensionOf(path)] ?? "application/octet-stream" }));
    }
    const res = await fetch(`${API}${base}/assets/upload?base64=true`, { method: "POST", headers: { authorization: `Bearer ${session.jwt}` }, body: form });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.success) throw new HttpError(`Cloudflare: ${body?.errors?.map((e: { message: string }) => e.message).join("; ") || res.statusText}`, 502);
    if (body.result?.jwt) jwt = body.result.jwt;
  }

  step("visual.step.cfPublish");
  const metadata = {
    main_module: server ? "entry.mjs" : "worker.js",
    compatibility_date: "2026-01-01",
    ...(server ? workerSettings(server) : {}),
    bindings: [{ type: "assets", name: "ASSETS" }, ...(bindings ?? [])],
    tags: [TAG],
    assets: { jwt, config: { html_handling: "auto-trailing-slash", not_found_handling: existsSync(join(dist, "404.html")) ? "404-page" : "none", ...rules } },
  };
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  if (server) for (const path of workerModules(server)) form.append(path, new File([readFileSync(join(server, path))], path, { type: "application/javascript+module" }));
  else form.append("worker.js", new File([WORKER], "worker.js", { type: "application/javascript+module" }));
  await cf(token, `${base}/scripts/${name}`, { method: "PUT", body: form });
  await cf(token, `${base}/scripts/${name}/subdomain`, { method: "POST", body: JSON.stringify({ enabled: true, previews_enabled: false }) });
  return `https://${name}.${subdomain}.workers.dev`;
};

/** First Cloudflare account the granted token can see (same shortcut as deployToWorkers). */
export const firstCloudflareAccount = async (token: string) => {
  const [account] = (await cf(token, "/accounts")) as { id: string }[];
  if (!account) throw new Error("Cloudflare account not found");
  return account.id;
};

/** The Workers Builds tag of a Worker (connectGit and build status both need it). */
export const findWorkerTag = async (token: string, accountId: string, worker: string) => {
  const scripts = await rawCf(token, `/accounts/${accountId}/workers/scripts`);
  const script = scripts.ok ? (scripts.result as { id: string; tag?: string }[] | undefined)?.find((s) => s.id === worker) : undefined;
  return { ok: scripts.ok, status: scripts.status, errors: scripts.errors, tag: script?.tag };
};

export type LatestBuild = { uuid: string; state: BuildState; at?: string; log?: string };

const buildLog = async (token: string, accountId: string, uuid: string) => {
  const res = await fetch(`${API}/accounts/${accountId}/builds/builds/${uuid}/logs`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) return "";
  const text = await res.text().catch(() => "");
  let raw: unknown = text;
  try {
    const body = JSON.parse(text);
    raw = body && typeof body === "object" && "result" in body ? body.result : body;
  } catch {}
  return buildLogTail(raw, [token, accountId]);
};

/** Latest Workers Build for a Worker tag, with the log tail when it failed. */
export const latestBuild = async (token: string, accountId: string, workerTag: string): Promise<LatestBuild | null> => {
  const result: any = await cf(token, `/accounts/${accountId}/builds/workers/${encodeURIComponent(workerTag)}/builds`);
  const rows: any[] = Array.isArray(result) ? result : Array.isArray(result?.builds) ? result.builds : Array.isArray(result?.items) ? result.items : [];
  const builds: LatestBuild[] = rows.map((b) => {
    const at = b?.createdOn ?? b?.created_on ?? b?.created_at ?? b?.created;
    return {
      uuid: String(b?.uuid ?? b?.build_uuid ?? b?.id ?? ""),
      state: buildState(b?.status, b?.outcome, b?.build_outcome, b?.result),
      at: typeof at === "string" ? at : at instanceof Date ? at.toISOString() : undefined,
    };
  });
  if (!builds.length) return null;
  const ranked = builds.map((b, i) => ({ b, i, t: b.at ? Date.parse(b.at) : NaN }));
  const dated = ranked.filter((r) => !Number.isNaN(r.t));
  const newest = dated.length ? dated.reduce((a, b) => (b.t > a.t ? b : a)) : ranked[0];
  const build = newest.b;
  if (build.state === "failed" && build.uuid) build.log = await buildLog(token, accountId, build.uuid);
  return build;
};

/** Latest Workers Build state for a site; only editors may read it. */
export const workerBuildStatus = async (site: { canEdit: boolean; t: (key: Key) => string; repo: string }, token: string | null) => {
  if (!site.canEdit) throw new HttpError(site.t("site.err.readOnly"), 403);
  if (!token) return { state: "none" as const };
  const accountId = await firstCloudflareAccount(token).catch(() => null);
  if (!accountId) return { state: "none" as const };
  const tag = (await findWorkerTag(token, accountId, workerName(site.repo))).tag;
  if (!tag) return { state: "none" as const };
  const build = await latestBuild(token, accountId, tag);
  if (!build) return { state: "none" as const };
  return { state: build.state, ...(build.log ? { log: build.log } : {}), ...(build.at ? { at: build.at } : {}) };
};

export type ConnectStep = { step: "wrangler" | "connection" | "worker" | "token" | "trigger"; ok: boolean; status: number; errors: string[] };
export type ConnectResult = { ok: boolean; steps: ConnectStep[]; reason?: "githubApp" | "token" | "other"; detail?: string; triggerUuid?: string };

const rawCf = async (token: string, path: string, init: RequestInit = {}) => {
  const res = await fetch(API + path, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(typeof init.body === "string" ? { "content-type": "application/json" } : {}) },
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {}
  const errors: string[] = Array.isArray(body?.errors)
    ? body.errors.map((e: { code?: number | string; message?: string }) => [e.code, e.message].filter((v) => v !== undefined && v !== "").join(": ") || JSON.stringify(e))
    : body?.success === false
      ? [res.statusText || "Cloudflare error"]
      : [];
  return { ok: res.ok && body?.success !== false, status: res.status, result: body?.result, errors };
};

const githubAppMissing = (text: string) => /github[^.;]*app|app[^.;]*github|not\s+installed|not\s+connected|installation/i.test(text);

const wranglerConfig = (name: string) =>
  JSON.stringify(
    {
      name,
      compatibility_date: new Date().toISOString().slice(0, 10),
      assets: { directory: "./dist", html_handling: "auto-trailing-slash", not_found_handling: "404-page" },
    },
    null,
    2,
  ) + "\n";

/**
 * Connects the deployed Worker to its GitHub repo so Cloudflare Workers Builds rebuilds and publishes on every push.
 * Idempotent: the repo connection is replaced, an existing trigger UUID is reused.
 */
export const connectGit = async (token: string, accountId: string, site: Site, worker: string): Promise<ConnectResult> => {
  const steps: ConnectStep[] = [];
  const due = (reason: "githubApp" | "token" | "other", detail: string, extra: Partial<ConnectResult> = {}): ConnectResult => ({
    ok: false,
    steps,
    reason,
    detail: detail.slice(0, 1000),
    ...extra,
  });

  const hasWrangler = site.tree.entries.some((e) => e.path === "wrangler.jsonc");
  try {
    const changes: Change[] = [];
    if (!hasWrangler) changes.push({ path: "wrangler.jsonc", content: Buffer.from(wranglerConfig(worker)).toString("base64") });
    const entries = site.tree.entries;
    const pkgEntry = entries.find((e: any) => e.path === "package.json" && e.type === "blob");
    const lockEntry = entries.find((e: any) => e.path === "pnpm-lock.yaml" && e.type === "blob");
    const pnpmOnly = !!lockEntry && !entries.some((e: any) => e.path === "package-lock.json" || e.path === "yarn.lock");
    if (pkgEntry && pnpmOnly) {
      const text = await readBlob(site.octokit, site.owner, site.repo, pkgEntry).catch(() => null);
      const patched = text == null ? null : addPackageManager(text);
      if (patched != null) changes.push({ path: "package.json", content: Buffer.from(patched).toString("base64") });
      let hasPackageManager = patched != null;
      if (!hasPackageManager && text != null) {
        try {
          const parsed = JSON.parse(text);
          hasPackageManager = !!parsed && typeof parsed === "object" && !Array.isArray(parsed) && "packageManager" in parsed;
        } catch {}
      }
      if (hasPackageManager) {
        const lockText = await readBlob(site.octokit, site.owner, site.repo, lockEntry).catch(() => null);
        const patchedLock = lockText == null ? null : withPnpmEnvLock(lockText);
        if (patchedLock != null) changes.push({ path: "pnpm-lock.yaml", content: Buffer.from(patchedLock).toString("base64") });
      }
    }
    // Existing Gitupcms sites (those that mount the edit loader, or the old Bridge) get the current loader on their next deploy.
    const layouts: { path: string; text: string }[] = [];
    for (const entry of entries) {
      if (entry.type !== "blob" || !/^src\/layouts\/.*\.astro$/.test(entry.path)) continue;
      const text = await readBlob(site.octokit, site.owner, site.repo, entry).catch(() => null);
      if (text != null && /Bridge|GitupcmsEdit/.test(text)) layouts.push({ path: entry.path, text });
    }
    if (layouts.length) {
      const editEntry = entries.find((e: any) => e.path === EDIT_COMPONENT_PATH && e.type === "blob");
      const currentEdit = editEntry ? await readBlob(site.octokit, site.owner, site.repo, editEntry).catch(() => null) : null;
      const desiredEdit = editLoaderSource();
      if (currentEdit !== desiredEdit) changes.push({ path: EDIT_COMPONENT_PATH, content: Buffer.from(desiredEdit, "utf8").toString("base64") });
      for (const layout of layouts) {
        if (layout.text.includes("GitupcmsEdit")) continue;
        const next = ensureEditLoader(layout.text);
        if (next != null && next !== layout.text) changes.push({ path: layout.path, content: Buffer.from(next, "utf8").toString("base64") });
      }
    }
    // Sites made before the rename: WuppyCMS names become Gitupcms, and the unused preview bridge goes.
    let cleaned = false;
    if (needsRebrand(entries.filter((e: any) => e.type === "blob").map((e: any) => e.path))) {
      const read = await readBlobs(site.octokit, site.owner, site.repo, entries.filter((e: any) => e.type === "blob" && (rebrandable(e.path) || e.path === MANIFEST)));
      const texts = new Map([...read].filter((f): f is [string, string] => f[1] != null && f[0] !== MANIFEST));
      for (const c of changes) if (rebrandable(c.path) && c.content) texts.set(c.path, Buffer.from(c.content, "base64").toString("utf8"));
      let manifest = null;
      try {
        manifest = JSON.parse(read.get(MANIFEST) ?? "null");
      } catch {}
      const done = rebrandSite(texts, manifest?.files ? manifest : null);
      if (done.manifest) done.write.set(MANIFEST, `${JSON.stringify(done.manifest, null, 2)}\n`);
      cleaned = done.write.size + done.remove.length > 0;
      for (const [path, text] of done.write) {
        const at = changes.findIndex((c) => c.path === path);
        if (at >= 0) changes.splice(at, 1);
        changes.push({ path, content: Buffer.from(text, "utf8").toString("base64") });
      }
      for (const path of done.remove) changes.push({ path, delete: true });
    }
    if (changes.length > 0) {
      const onlyLoader = cleaned || !changes.some((c) => c.path !== EDIT_COMPONENT_PATH && !c.path.startsWith("src/layouts/"));
      await commitFiles(site.octokit, {
        owner: site.owner,
        repo: site.repo,
        branch: site.branch,
        author: site.author,
        message: onlyLoader
          ? (cleaned ? "Update the Gitupcms files of the site (via Gitupcms)" : "Update the live edit loader (via Gitupcms)")
          : hasWrangler
            ? "Add packageManager for Cloudflare Workers Builds (via Gitupcms)"
            : "Add wrangler.jsonc for Cloudflare Workers Builds (via Gitupcms)",
        changes,
      });
    }
    steps.push({ step: "wrangler", ok: true, status: 200, errors: [] });
  } catch (e: any) {
    const errors = [String(e?.message ?? e)];
    steps.push({ step: "wrangler", ok: false, status: e?.status ?? 0, errors });
    return due("other", errors.join("; "));
  }

  const base = `/accounts/${accountId}`;
  const connection = await rawCf(token, `${base}/builds/repos/connections`, {
    method: "PUT",
    body: JSON.stringify({
      provider_account_id: String(site.ownerId),
      provider_account_name: site.owner,
      provider_type: "github",
      repo_id: String(site.repoId),
      repo_name: site.repo,
    }),
  });
  steps.push({ step: "connection", ok: connection.ok, status: connection.status, errors: connection.errors });
  if (!connection.ok) {
    const detail = connection.errors.join("; ") || `Cloudflare error ${connection.status}`;
    return due(githubAppMissing(detail) ? "githubApp" : "other", detail);
  }
  const repoConnectionUuid = connection.result?.repo_connection_uuid;
  if (!repoConnectionUuid) {
    steps[steps.length - 1].ok = false;
    steps[steps.length - 1].errors.push("missing repo_connection_uuid");
    return due("other", "missing repo_connection_uuid");
  }

  const scripts = await findWorkerTag(token, accountId, worker);
  const externalScriptId = scripts.tag;
  steps.push({ step: "worker", ok: Boolean(scripts.ok && externalScriptId), status: scripts.status, errors: scripts.errors });
  if (!scripts.ok || !externalScriptId) {
    const detail = scripts.errors.join("; ") || (scripts.ok ? `Worker "${worker}" has no tag` : `Cloudflare error ${scripts.status}`);
    if (scripts.ok) steps[steps.length - 1].errors.push(detail);
    return due("other", detail);
  }

  let tokens = await rawCf(token, `${base}/builds/tokens`);
  let buildTokenUuid: string | undefined = (tokens.result as { build_token_uuid?: string }[] | undefined)?.[0]?.build_token_uuid;
  if (tokens.ok && !buildTokenUuid) {
    const created = await rawCf(token, `${base}/builds/tokens`, { method: "POST", body: JSON.stringify({}) });
    buildTokenUuid = created.result?.build_token_uuid ?? (Array.isArray(created.result) ? created.result[0]?.build_token_uuid : undefined);
    if (!created.ok || !buildTokenUuid) {
      const detail = created.errors.join("; ") || "Could not create a Cloudflare build token";
      steps.push({ step: "token", ok: false, status: created.status, errors: created.errors.length ? created.errors : [detail] });
      return due("token", detail);
    }
  }
  steps.push({ step: "token", ok: Boolean(tokens.ok && buildTokenUuid), status: tokens.status, errors: tokens.errors });
  if (!tokens.ok || !buildTokenUuid) {
    const detail = tokens.errors.join("; ") || "Could not read a Cloudflare build token";
    if (tokens.ok) steps[steps.length - 1].errors.push(detail);
    return due("token", detail);
  }

  const saved = gitTriggerUuid(site);
  if (saved) {
    const patch = await rawCf(token, `${base}/builds/triggers/${saved}`, {
      method: "PATCH",
      body: JSON.stringify({
        build_command: "npm run build",
        deploy_command: "npx wrangler deploy",
      }),
    });
    steps.push({ step: "trigger", ok: patch.ok, status: patch.status, errors: patch.errors });
    return { ok: true, steps, triggerUuid: saved };
  }

  const trigger = await rawCf(token, `${base}/builds/triggers`, {
    method: "POST",
    body: JSON.stringify({
      trigger_name: "Production",
      branch_includes: [site.branch],
      branch_excludes: [],
      path_includes: ["*"],
      path_excludes: [],
      build_command: "npm run build",
      deploy_command: "npx wrangler deploy",
      root_directory: "/",
      external_script_id: externalScriptId,
      repo_connection_uuid: repoConnectionUuid,
      build_token_uuid: buildTokenUuid,
    }),
  });
  const triggerUuid = trigger.result?.trigger_uuid;
  steps.push({ step: "trigger", ok: Boolean(trigger.ok && triggerUuid), status: trigger.status, errors: trigger.errors });
  if (!trigger.ok || !triggerUuid) {
    const detail = trigger.errors.join("; ") || `Cloudflare error ${trigger.status}`;
    if (trigger.ok) steps[steps.length - 1].errors.push("missing trigger_uuid");
    return due("other", detail);
  }
  saveGitTrigger(site, triggerUuid);
  return { ok: true, steps, triggerUuid };
};
