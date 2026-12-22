/** Runs an app's checks (app-kit/check.mjs) on the site with its unpublished changes, one at a time per server, and remembers which code passed. */
import { randomUUID } from "node:crypto";
import { APP_FILE, appAstroConfig, appInfo, MIGRATIONS, newTables, appPackages, appWrangler, codeHash, isCode, isKitFile, kitFiles } from "./app.ts";
import { workerName } from "./cloudflare.ts";
import { runAppCheck } from "./devserver.ts";
import { HttpError, readBlobs, type Change } from "./github.ts";
import { errorText, type Key } from "./i18n.ts";
import type { Site } from "./site.ts";

export type CheckLine = { id: string; ok: boolean; detail?: string };
type Job = { id: string; hash: string; running: boolean; step: Key; progress: number; lines: CheckLine[]; error?: string; passed?: boolean; url?: string; support?: Map<string, string>; changes: Changes };
/** What the owner is about to publish, in the words of the app. */
type Changes = { pages: { path: string; access: string; isNew: boolean }[]; tables: string[]; files: string[]; panel: { path: string; label: string }[] };
// shortcut: in memory, so a CMS restart asks for the checks again; store the passed hash in SQLite if that gets in the way.
const jobs: Map<string, Job> = ((globalThis as any).__gitupcmsAppChecks ??= new Map());
const keyOf = (site: Pick<Site, "owner" | "repo" | "branch">) => `${site.owner}/${site.repo}/${site.branch}`.toLowerCase();

const text = (c: Change) => Buffer.from(c.content ?? "", "base64").toString("utf8");
const hashOf = (site: Site, changes: Change[]) => codeHash(site.tree.entries.filter((e) => e.type === "blob"), changes.filter((c) => c.content != null).map((c) => ({ path: c.path, content: c.content! })));

/** These changes make or change an app's code, so they are published only after the checks. */
export const needsCheck = (site: Pick<Site, "sha">, changes: Pick<Change, "path">[]) => (site.sha(APP_FILE) || changes.some((c) => c.path === APP_FILE) ? changes.some((c) => isCode(c.path)) : false);

const describe = async (site: Site, changes: Change[]): Promise<Changes> => {
  const old = site.tree.entries.find((e) => e.path === APP_FILE);
  const before = old ? ((await readBlobs(site.octokit, site.owner, site.repo, [old])).get(APP_FILE) ?? null) : null;
  const change = changes.find((c) => c.path === APP_FILE);
  const had = new Set(appInfo(before).routes.map((r) => r.path));
  const info = appInfo(change ? text(change) : before);
  return {
    pages: info.routes.map((r) => ({ ...r, isNew: !had.has(r.path) })),
    panel: info.panel,
    tables: changes.filter((c) => c.path.startsWith(MIGRATIONS)).flatMap((c) => newTables(text(c))),
    files: changes.map((c) => c.path),
  };
};

/** The kit and the settings of the site that go along with an app. */
const supportFiles = async (site: Site, changes: Change[]) => {
  const config = site.tree.entries.find((e) => /^astro\.config\.(m?[jt]s|cjs)$/.test(e.path));
  const pkg = site.tree.entries.find((e) => e.path === "package.json");
  if (!config || !pkg) throw new HttpError(site.t("app.err.config"), 400);
  const now = await readBlobs(site.octokit, site.owner, site.repo, [config, pkg]);
  const changedConfig = changes.find((c) => c.path === config.path);
  return new Map([
    ...[...kitFiles()].map(([path, content]) => [`src/${path}`, content] as const),
    ["package.json", appPackages(now.get("package.json") ?? "{}")],
    [config.path, appAstroConfig(changedConfig ? text(changedConfig) : (now.get(config.path) ?? ""))],
    ["wrangler.jsonc", appWrangler(workerName(site.repo))],
  ]);
};

export const startCheck = async (site: Site, changes: Change[]) => {
  const kit = changes.find((c) => isKitFile(c.path));
  if (kit) throw new HttpError(site.t("visual.err.notEditable", { path: kit.path }), 400);
  const key = keyOf(site);
  if ([...jobs.values()].some((j) => j.running)) throw new HttpError(site.t(jobs.get(key)?.running ? "app.err.running" : "app.err.busy"), 409);
  const job: Job = { id: randomUUID(), hash: hashOf(site, changes), running: true, step: "visual.step.starting", progress: 0, lines: [], changes: { pages: [], tables: [], files: [], panel: [] } };
  jobs.set(key, job);
  void (async () => {
    job.changes = await describe(site, changes);
    job.support = await supportFiles(site, changes);
    const overlay = new Map<string, Buffer>([...job.support].map(([path, content]) => [path, Buffer.from(content)]));
    for (const c of changes) if (c.content != null && !job.support.has(c.path)) overlay.set(c.path, Buffer.from(c.content, "base64"));
    const { url, lock } = await runAppCheck(site, overlay, job, (line) => job.lines.push(line));
    // The lockfile has the app's packages now; Cloudflare's build refuses one that does not match package.json.
    if (lock) job.support.set(lock.path, lock.content);
    job.passed = Boolean(url) && job.lines.every((l) => l.ok);
    job.url = url;
  })()
    .catch((e) => (job.error = String(e.stderr || errorText(site.t, e)).trim().slice(-1500)))
    .finally(() => (job.running = false));
  return checkStatus(site);
};

export const checkStatus = (site: Site) => {
  const job = jobs.get(keyOf(site));
  if (!job) return null;
  return { id: job.id, running: job.running, step: site.t(job.step), progress: job.progress, lines: job.lines.filter((l) => l.id !== "serve"), passed: Boolean(job.passed), error: job.error ?? null, canTry: Boolean(job.url), changes: job.changes };
};
export const tryUrl = (site: Site) => jobs.get(keyOf(site))?.url ?? null;

/** The kit's files to commit with these changes; refuses code that did not pass. */
export const passedSupport = (site: Site, changes: Change[]) => {
  const job = jobs.get(keyOf(site));
  if (!job?.passed || job.running || job.hash !== hashOf(site, changes)) throw new HttpError(site.t("app.err.notPassed"), 409);
  return job.support!;
};
