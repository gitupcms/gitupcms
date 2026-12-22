/**
 * Runs `astro dev` for a site with no deployed URL (e.g. just created from a template),
 * so the AI Editor can still show it. This executes the repo's own code on this machine,
 * so it is on under `astro dev` and otherwise only with PREVIEW_RUNNER=1 (self-hosted).
 * With PREVIEW_DOCKER=<node image> the install and `astro dev` run in a locked-down container instead of on the host.
 */
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import type { Site } from "./site";
import type { Key } from "./i18n";

// Outside the CMS folder, so its own dev watcher and type check never see the copies.
const ROOT = resolve(process.env.PREVIEW_DIR || join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "gitupcms", "previews"));
const MAX_RUNNING = 3;
const SYNC_EVERY = 15_000;
const IMAGE = process.env.PREVIEW_DOCKER;
const SITE_PORT = 4321;

type Runner = {
  dir: string;
  state: "starting" | "ready" | "failed";
  /** What it is doing, as an i18n key (shown in the viewer's language). */
  step: Key;
  /** 0–100 for the whole start: download, install, astro dev. */
  progress: number;
  url?: string;
  error?: string;
  proc?: ChildProcess;
  used: number;
  synced: number;
  syncing?: Promise<void>;
  reported?: boolean;
};

// Survives module reloads under `astro dev`, so a reload does not start a second server.
const runners: Map<string, Runner> = ((globalThis as any).__gitupcmsRunners ??= new Map());

export const devPreviewEnabled = () => (process.env.PREVIEW_RUNNER ? process.env.PREVIEW_RUNNER === "1" : Boolean(import.meta.env.DEV));

const keyOf = (site: Pick<Site, "owner" | "repo" | "branch">) => `${site.owner}__${site.repo}__${site.branch}`.toLowerCase().replace(/[^a-z0-9._-]/g, "_");

// The site's code gets no CMS secrets (auth, GitHub, AI keys): only what a build needs.
const childEnv = () => {
  const env: Record<string, string> = { NODE_ENV: "development", ASTRO_TELEMETRY_DISABLED: "1" };
  for (const k of ["PATH", "HOME", "LANG", "TMPDIR", "XDG_CACHE_HOME", "PNPM_HOME", "COREPACK_HOME"]) if (process.env[k]) env[k] = process.env[k]!;
  return env;
};

const git = async (site: Site, cwd: string, ...args: string[]) => {
  const { token } = (await site.octokit.auth()) as { token: string };
  const auth = Buffer.from(`x-access-token:${token}`).toString("base64");
  // Token through env, so it never lands in .git/config, the process list or an error message.
  const env = { ...childEnv(), GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.extraHeader", GIT_CONFIG_VALUE_0: `Authorization: Basic ${auth}` };
  await promisify(execFile)("git", args, { cwd, env, maxBuffer: 16 * 1024 * 1024 });
};

const run = (cmd: string, args: string[], cwd: string) => promisify(execFile)(cmd, args, { cwd, env: childEnv(), maxBuffer: 64 * 1024 * 1024, timeout: 10 * 60_000 });

const installer = (dir: string): [string, string[]] => {
  // Install scripts are skipped: Astro's dependencies ship prebuilt binaries.
  // In the container pnpm and yarn come from corepack (in the node image); shortcut: bun sites install with npm there, add bun to the image if one needs it.
  if (existsSync(join(dir, "pnpm-lock.yaml"))) return IMAGE ? ["corepack", ["pnpm", "install", "--ignore-scripts", "--reporter=append-only"]] : ["pnpm", ["install", "--ignore-scripts", "--reporter=append-only"]];
  if (!IMAGE && (existsSync(join(dir, "bun.lock")) || existsSync(join(dir, "bun.lockb")))) return ["bun", ["install", "--ignore-scripts"]];
  if (existsSync(join(dir, "yarn.lock"))) return IMAGE ? ["corepack", ["yarn", "install", "--ignore-scripts"]] : ["yarn", ["install", "--ignore-scripts"]];
  return ["npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"]];
};

/** The host's certificate list: slim images have none, and Cloudflare's local runtime (an app's build and checks) does not start without one. */
const CERTIFICATES = ["/etc/ssl/certs/ca-certificates.crt", "/etc/pki/tls/certs/ca-bundle.crt", "/etc/ssl/cert.pem"].find((f) => existsSync(f));

const containerName = (dir: string, role: string) => `gitupcms-${basename(dir)}-${role}`;

/**
 * `docker run` for one command of the site: only its folder is mounted (plus its own home for package caches), as the CMS's
 * uid, read-only root, no capabilities, capped memory/CPU/processes, port published on the host's loopback only.
 * Block the cloud metadata address on the host (DOCKER-USER chain), the containers can reach the internet for npm.
 */
export const dockerArgs = (image: string, dir: string, role: string, cmd: string[], port?: number, extra: string[] = []) => {
  const home = `${dir}.home`;
  mkdirSync(home, { recursive: true });
  return [
    "run", "--rm", "--init", "--name", containerName(dir, role), "--label", `gitupcms.previews=${ROOT}`,
    // A CMS restart must not pass its SIGTERM on to `astro dev`: the next CMS takes the container over (see adopt).
    ...(role === "dev" ? ["--sig-proxy=false"] : []),
    "--user", `${process.getuid?.() ?? 1000}:${process.getgid?.() ?? 1000}`,
    "--read-only", "--tmpfs", "/tmp", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
    "--memory", role === "app" || role === "install" ? "1536m" : "1g", "--cpus", "1", "--pids-limit", "512",
    "-v", `${dir}:/site`, "-v", `${home}:/home/site`, "-w", "/site",
    "-e", "HOME=/home/site", "-e", `NODE_ENV=${role === "build" || role === "app" ? "production" : "development"}`, "-e", "ASTRO_TELEMETRY_DISABLED=1", "-e", "COREPACK_ENABLE_DOWNLOAD_PROMPT=0",
    ...(port ? ["-p", `127.0.0.1:${port}:${SITE_PORT}`] : []),
    ...(CERTIFICATES ? ["-v", `${CERTIFICATES}:/etc/ssl/certs/ca-certificates.crt:ro`, "-e", "SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt"] : []),
    ...extra,
    image, ...cmd,
  ];
};

/** The command for `cmd` in the site's folder: as is, or inside the container. */
const sandboxed = (dir: string, role: string, cmd: string[], port?: number, extra?: string[]): [string, string[]] =>
  IMAGE ? ["docker", dockerArgs(IMAGE, dir, role, cmd, port, extra)] : [cmd[0], cmd.slice(1)];

/** Removes a container a killed CMS left behind (no-op without one). */
const removeContainer = (dir: string, role: string) => (IMAGE ? run("docker", ["rm", "-f", containerName(dir, role)], ROOT).catch(() => {}) : Promise.resolve());

// A stop or restart (a deploy) kills the CMS without an "exit" event and dockerd keeps its containers.
// Running `astro dev` containers are taken over by the next request for their site, so a deploy or F5 does not restart the preview; the rest are removed.
const adoptable = new Set<string>();
const leftovers = IMAGE
  ? run("docker", ["ps", "-a", "--filter", `label=gitupcms.previews=${ROOT}`, "--format", "{{.Names}} {{.State}}"], process.cwd())
      .then(async ({ stdout }) => {
        const all = stdout.trim().split("\n").filter(Boolean).map((l) => l.split(" "));
        all.filter(([name, state]) => name.endsWith("-dev") && state === "running").forEach(([name]) => adoptable.add(name));
        const rest = all.map(([name]) => name).filter((name) => !adoptable.has(name));
        if (rest.length) await run("docker", ["rm", "-f", ...rest], process.cwd());
        // Nobody opened these sites again: free their memory.
        setTimeout(() => adoptable.size && run("docker", ["rm", "-f", ...adoptable], process.cwd()).catch(() => {}).finally(() => adoptable.clear()), 10 * 60_000).unref();
      })
      .catch(() => {})
  : Promise.resolve();

/** The URL of this site's `astro dev` container left running by the previous CMS process, if it still answers. */
const adopt = async (dir: string) => {
  const name = containerName(dir, "dev");
  if (!adoptable.delete(name)) return;
  const port = await run("docker", ["port", name, String(SITE_PORT)], ROOT).then(({ stdout }) => /:(\d+)\s*$/m.exec(stdout)?.[1], () => undefined);
  const url = port && `http://localhost:${port}`;
  if (url && (await fetch(url, { signal: AbortSignal.timeout(5000) }).then(() => true, () => false))) return url;
  await removeContainer(dir, "dev");
};

/** Runs the installer and moves `r.progress` from 15 to 85 while it works. */
const install = (r: Pick<Runner, "dir" | "progress">) =>
  new Promise<void>((ok, fail) => {
    const tool = installer(r.dir);
    const [cmd, args] = sandboxed(r.dir, "install", tool.flat());
    const proc = spawn(cmd, args, { cwd: r.dir, env: childEnv() });
    const started = Date.now();
    let total = 0;
    let log = "";
    const bump = (n: number) => (r.progress = Math.max(r.progress, Math.min(85, Math.round(n))));
    // shortcut: real counts only from pnpm ("Packages: +N" / "resolved N", "added N"); other installers get a time-based estimate.
    const tick = setInterval(() => bump(15 + 60 * (1 - Math.exp(-(Date.now() - started) / 45_000))), 1000);
    const read = (d: Buffer) => {
      const text = String(d);
      log = (log + text).slice(-4000);
      // "Packages: +N" can come after the first progress lines; until then "resolved N" (the lockfile's count) stands in.
      total = Number(/Packages: \+(\d+)/.exec(text)?.[1] ?? 0) || total || Number([...text.matchAll(/resolved (\d+)/g)].pop()?.[1] ?? 0);
      const added = [...text.matchAll(/added (\d+)/g)].pop()?.[1];
      if (total && added) bump(15 + (70 * Number(added)) / total);
    };
    proc.stdout.on("data", read);
    proc.stderr.on("data", read);
    const timeout = setTimeout(() => proc.kill(), 10 * 60_000);
    proc.on("error", fail);
    proc.on("close", (code) => {
      clearInterval(tick);
      clearTimeout(timeout);
      if (code === 0) return ok(void bump(85));
      fail(Object.assign(new Error(`${tool[1][0] === "install" ? tool[0] : tool[1][0]} install failed (exit ${code})`), { stderr: log }));
    });
  });

const freePort = () =>
  new Promise<number>((ok, fail) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => ok(port));
    });
    s.on("error", fail);
  });

const stop = (key: string) => {
  const r = runners.get(key);
  r?.proc?.kill();
  // Killing `docker run` leaves the container running (no sig-proxy), and an adopted one has no child process here.
  if (r) void removeContainer(r.dir, "dev");
  runners.delete(key);
};

/** Clones the branch into `dir`, or resets the copy there to its latest commit. */
const pull = async (site: Site, dir: string) => {
  if (!existsSync(join(dir, ".git"))) {
    rmSync(dir, { recursive: true, force: true });
    await git(site, ROOT, "clone", "-q", "--depth", "1", "--branch", site.branch, `https://github.com/${site.owner}/${site.repo}.git`, dir);
  } else await git(site, dir, "fetch", "-q", "--depth", "1", "origin", site.branch).then(() => git(site, dir, "reset", "-q", "--hard", "FETCH_HEAD"));
};

const boot = async (site: Site, r: Runner) => {
  mkdirSync(ROOT, { recursive: true });
  await leftovers;
  const adopted = IMAGE && (await adopt(r.dir));
  if (adopted) {
    // synced stays 0: the next request pulls the branch into it.
    // shortcut: nothing notices if an adopted container dies later (the frame shows "Could not reach"); watch it with `docker wait` if that happens.
    r.url = adopted;
    r.progress = 100;
    r.state = "ready";
    return;
  }
  r.step = "visual.step.download";
  r.progress = 5;
  await pull(site, r.dir);
  r.synced = Date.now();

  r.step = "visual.step.installFirst";
  r.progress = 15;
  await removeContainer(r.dir, "install");
  await install(r);

  r.step = "visual.step.astroDev";
  r.progress = 90;
  const port = await freePort();
  // localhost, not 127.0.0.1: same site as a CMS on localhost, so Vite serves it images (it blocks cross-site no-cors requests).
  const url = `http://localhost:${port}`;
  let log = "";
  // A CMS that was killed (not exited) leaves its astro dev behind: stop it before starting another.
  const pidFile = `${r.dir}.pid`;
  try {
    process.kill(Number(readFileSync(pidFile, "utf8")));
  } catch {}
  await removeContainer(r.dir, "dev");
  // Astro 7's dev lock names a pid; every fresh container reuses the same pids, so a stale one looks alive.
  rmSync(join(r.dir, ".astro", "dev.json"), { force: true });
  // The project's Astro preferences: no dev toolbar over the preview.
  mkdirSync(join(r.dir, ".astro"), { recursive: true });
  writeFileSync(join(r.dir, ".astro", "settings.json"), JSON.stringify({ devToolbar: { enabled: false } }));
  const [cmd, args] = IMAGE
    ? sandboxed(r.dir, "dev", ["node_modules/.bin/astro", "dev", "--host", "0.0.0.0", "--port", String(SITE_PORT)], port)
    : [join(r.dir, "node_modules", ".bin", "astro"), ["dev", "--host", "127.0.0.1", "--port", String(port)]];
  const proc = spawn(cmd, args, { cwd: r.dir, env: childEnv() });
  r.proc = proc;
  if (proc.pid) writeFileSync(pidFile, String(proc.pid));
  proc.stdout.on("data", (d) => (log = (log + d).slice(-4000)));
  proc.stderr.on("data", (d) => (log = (log + d).slice(-4000)));
  proc.on("exit", (code) => {
    if (![...runners.values()].includes(r)) return;
    r.state = "failed";
    r.error = `astro dev stopped (exit ${code}).\n${log.trim().split("\n").slice(-8).join("\n")}`;
  });
  for (const started = Date.now(); Date.now() - started < 120_000; await new Promise((ok) => setTimeout(ok, 1000))) {
    if (r.state === "failed") return;
    const up = await fetch(url, { signal: AbortSignal.timeout(5000) }).then(
      () => true,
      () => false,
    );
    if (up) {
      r.url = url;
      r.progress = 100;
      r.state = "ready";
      return;
    }
  }
  throw new Error(`astro dev did not answer within 2 minutes.\n${log.trim().split("\n").slice(-8).join("\n")}`);
};

/** Pulls the branch into the running copy; astro dev hot-reloads the changed files. */
export const syncDevPreview = (site: Site, force = false) => {
  const r = runners.get(keyOf(site));
  if (!r || r.state !== "ready" || (!force && Date.now() - r.synced < SYNC_EVERY)) return r?.syncing ?? Promise.resolve();
  r.synced = Date.now();
  const deps = () => ["package.json", "pnpm-lock.yaml", "package-lock.json", "yarn.lock", "bun.lock"].map((f) => (existsSync(join(r.dir, f)) ? readFileSync(join(r.dir, f), "utf8") : "")).join("\0");
  const before = deps();
  let head = "";
  r.syncing = run("git", ["rev-parse", "HEAD"], r.dir)
    .then((o) => (head = o.stdout.trim()))
    .then(() => git(site, r.dir, "fetch", "-q", "--depth", "1", "origin", site.branch))
    .then(() => git(site, r.dir, "reset", "-q", "--hard", "FETCH_HEAD"))
    // astro dev misses some changes git reset writes (a component's <style> stayed stale): touching them again makes it reload them.
    // git rewrites a file as delete + add, and only a "change" event drops astro's cached compile.
    .then(() => new Promise((ok) => setTimeout(ok, 1000)))
    .then(() => run("git", ["diff", "--name-only", head, "HEAD"], r.dir))
    .then(({ stdout }) => stdout.split("\n").filter(Boolean).forEach((f) => existsSync(join(r.dir, f)) && utimesSync(join(r.dir, f), new Date(), new Date())))
    // New or changed packages (a toolbar app, an integration): the next request reinstalls and restarts astro dev.
    .then(() => void (deps() !== before && stop(keyOf(site))))
    .catch(() => {})
    .finally(() => (r.syncing = undefined));
  return r.syncing;
};

/** The local dev server's URL once it answers; until then what it is doing, or why it failed. */
export const devPreview = (site: Site): { url: string } | { step: Key; progress: number } | { error: string } => {
  const key = keyOf(site);
  let r = runners.get(key);
  // A failure is shown once; the next request (the editor's reload button) tries again.
  if ((r?.state === "failed" && r.reported) || (r && !r.dir.startsWith(ROOT))) stop(key), (r = undefined);
  if (!r) {
    // shortcut: the least recently used server is stopped past MAX_RUNNING; no idle timeout yet.
    if (runners.size >= MAX_RUNNING) stop([...runners].sort((a, b) => a[1].used - b[1].used)[0][0]);
    r = { dir: join(ROOT, key), state: "starting", step: "visual.step.starting", progress: 0, used: Date.now(), synced: 0 };
    runners.set(key, r);
    const runner = r;
    boot(site, r).catch((e) => {
      runner.state = "failed";
      runner.error = String(e.stderr || e.message).trim().slice(-1500);
      runner.proc?.kill();
    });
  }
  r.used = Date.now();
  if (r.state === "ready") {
    void syncDevPreview(site);
    return { url: r.url! };
  }
  if (r.state === "failed") return (r.reported = true), { error: r.error ?? "The preview failed to start." };
  return { step: r.step, progress: r.progress };
};

/**
 * `astro build` of the branch in its own copy (the preview's keeps running `astro dev`), sandboxed like the preview.
 * Returns the output folder. `r` reports the step and progress.
 */
export const buildSite = async (site: Site, r: { step: Key; progress: number }) => {
  const dir = join(ROOT, `${keyOf(site)}--build`);
  mkdirSync(ROOT, { recursive: true });
  await leftovers;
  r.step = "visual.step.download";
  r.progress = 5;
  await pull(site, dir);
  r.step = "visual.step.install";
  r.progress = 15;
  await removeContainer(dir, "install");
  const progress = { dir, progress: 15 };
  const tick = setInterval(() => (r.progress = progress.progress), 1000);
  await install(progress).finally(() => clearInterval(tick));
  r.step = "visual.step.build";
  r.progress = 85;
  // shortcut: assumes Astro's default outDir (dist); read outDir from astro.config if a site changes it.
  rmSync(join(dir, "dist"), { recursive: true, force: true });
  await removeContainer(dir, "build");
  const [cmd, args] = IMAGE ? sandboxed(dir, "build", ["node_modules/.bin/astro", "build"]) : [join(dir, "node_modules", ".bin", "astro"), ["build"]];
  await promisify(execFile)(cmd, args, { cwd: dir, env: { ...childEnv(), NODE_ENV: "production" }, maxBuffer: 64 * 1024 * 1024, timeout: 10 * 60_000 }).catch((e) => {
    throw Object.assign(new Error("astro build failed."), { stderr: `astro build failed:\n${`${e.stdout ?? ""}${e.stderr ?? ""}`.trim().split("\n").slice(-15).join("\n")}` });
  });
  return join(dir, "dist");
};

const LOCKS = ["pnpm-lock.yaml", "package-lock.json", "yarn.lock", "bun.lock"];
/** Test copies of apps people are trying, by folder. */
const tries: Map<string, { proc: ChildProcess; at: number }> = ((globalThis as any).__gitupcmsTries ??= new Map());
const MAX_TRIES = 2;
const TRY_FOR = 30 * 60_000;
const stopTry = async (dir: string) => {
  const running = tries.get(dir);
  tries.delete(dir);
  // check.mjs stops its own server on SIGTERM; in a container everything goes with it.
  running?.proc.kill();
  await removeContainer(dir, "app");
};

/**
 * app-kit/check.mjs on the branch with `overlay` written over it, in its own copy, sandboxed like the preview.
 * When everything passed, that copy keeps running for half an hour to try by hand: `url`.
 */
export const runAppCheck = async (site: Site, overlay: Map<string, Buffer>, r: { step: Key; progress: number }, onLine: (line: { id: string; ok: boolean; detail?: string }) => void) => {
  const dir = join(ROOT, `${keyOf(site)}--app`);
  mkdirSync(ROOT, { recursive: true });
  await leftovers;
  await stopTry(dir);
  while (tries.size >= MAX_TRIES) await stopTry([...tries].sort((a, b) => a[1].at - b[1].at)[0][0]);
  r.step = "visual.step.download";
  r.progress = 5;
  await pull(site, dir);
  // Files of the last check that are not in the branch.
  await run("git", ["clean", "-fdq", "-e", "node_modules"], dir);
  for (const [path, content] of overlay) {
    const file = resolve(dir, path);
    if (!file.startsWith(`${dir}/`)) throw new Error(`${path} is outside the site.`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  r.step = "visual.step.install";
  r.progress = 15;
  await removeContainer(dir, "install");
  const progress = { dir, progress: 15 };
  const tick = setInterval(() => (r.progress = Math.round(progress.progress * 0.6)), 1000);
  await install(progress).finally(() => clearInterval(tick));
  r.step = "app.step.checks";
  r.progress = 55;
  const port = await freePort();
  const kit = join(process.cwd(), "app-kit");
  const [cmd, args] = IMAGE
    ? sandboxed(dir, "app", ["node", "/kit/check.mjs", "/site", "--serve", String(SITE_PORT)], port, ["-v", `${kit}:/kit:ro`, "-e", "GITUPCMS_BIND=0.0.0.0"])
    : [process.execPath, [join(kit, "check.mjs"), dir, "--serve", String(port)]];
  const proc = spawn(cmd, args, { cwd: dir, env: { ...childEnv(), NODE_ENV: "production" } });
  let rest = "";
  let log = "";
  const served = await new Promise<boolean>((done, fail) => {
    const timeout = setTimeout(() => (proc.kill(), void removeContainer(dir, "app"), fail(new Error("The checks took longer than 8 minutes."))), 8 * 60_000);
    proc.stdout.on("data", (d) => {
      const lines = (rest + d).split("\n");
      rest = lines.pop()!;
      for (const text of lines) {
        let line;
        try {
          line = JSON.parse(text);
        } catch {
          continue;
        }
        if (typeof line?.id !== "string") continue;
        onLine({ id: line.id, ok: line.ok === true, ...(line.detail ? { detail: String(line.detail).slice(0, 4000) } : {}) });
        r.progress = Math.min(97, r.progress + 3);
        if (line.id === "serve" && line.ok) clearTimeout(timeout), done(true);
      }
    });
    proc.stderr.on("data", (d) => (log = (log + d).slice(-4000)));
    proc.on("error", (e) => (clearTimeout(timeout), fail(e)));
    // 0 or 1: the checks ran. Anything else: they could not run at all.
    proc.on("close", (code) => (clearTimeout(timeout), code === 0 || code === 1 ? done(false) : fail(Object.assign(new Error(`The checks stopped (exit ${code}).`), { stderr: log }))));
  });
  r.progress = 100;
  if (!served) return {};
  tries.set(dir, { proc, at: Date.now() });
  setTimeout(() => tries.get(dir)?.proc === proc && void stopTry(dir), TRY_FOR).unref();
  const lock = LOCKS.find((f) => existsSync(join(dir, f)));
  return { url: `http://localhost:${port}`, lock: lock && { path: lock, content: readFileSync(join(dir, lock), "utf8") } };
};

/** What a running start is doing, without starting one (for the new-site dialog). */
export const devPreviewStatus = (site: Pick<Site, "owner" | "repo" | "branch">) => {
  const r = runners.get(keyOf(site));
  if (!r) return null;
  if (r.state === "failed") return { error: r.error ?? "The preview failed to start." };
  return { step: r.state === "ready" ? ("visual.step.ready" as Key) : r.step, progress: r.progress, ready: r.state === "ready" };
};

process.once("exit", () => (runners.forEach((r) => r.proc?.kill()), tries.forEach((t) => t.proc.kill())));
