/**
 * Deploys a built static site (Astro's dist/) to Cloudflare Workers with static assets, through the API
 * (https://developers.cloudflare.com/workers/static-assets/direct-upload/), as the user's connected Cloudflare account.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { extensionOf } from "./detect.ts";
import { HttpError } from "./github.ts";

const API = "https://api.cloudflare.com/client/v4";
/** Workers deployed by Gitupcms carry this tag, so a deploy never overwrites a Worker of the same name made elsewhere. */
const TAG = "wuppycms";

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

/** Uploads `dist` as the Worker `name` and returns its workers.dev address. */
export const deployToWorkers = async (token: string, dist: string, name: string, step: (text: string) => void) => {
  if (existsSync(join(dist, "_worker.js")) || existsSync(join(dist, "server")))
    throw new HttpError("This site renders pages on a server (an Astro adapter). Only static sites can be deployed to Cloudflare for now.", 400);
  // shortcut: deploys to the first account the user granted; add an account picker if people connect several.
  const [account] = (await cf(token, "/accounts")) as { id: string }[];
  if (!account) throw new HttpError("Your Cloudflare connection has no account. Connect Cloudflare again and pick an account.", 400);
  const base = `/accounts/${account.id}/workers`;
  const { subdomain } = (await cf(token, `${base}/subdomain`).catch(() => ({}))) as { subdomain?: string };
  if (!subdomain) throw new HttpError("Your Cloudflare account has no workers.dev subdomain yet. Open Workers & Pages in the Cloudflare dashboard once to pick one, then deploy again.", 400);
  const existing = ((await cf(token, `${base}/scripts`)) as { id: string; tags: string[] | null }[]).find((s) => s.id === name);
  if (existing && !existing.tags?.includes(TAG))
    throw new HttpError(`Your Cloudflare account already has a Worker named "${name}" that Gitupcms did not make, so it was left alone. Rename or delete it in Cloudflare to deploy here.`, 409);

  // _headers and _redirects are routing rules on Workers, not files to serve.
  const rules = Object.fromEntries(["_headers", "_redirects"].filter((f) => existsSync(join(dist, f))).map((f) => [f, readFileSync(join(dist, f), "utf8")]));
  // The site's own rules first: the first match wins.
  const pages = redirectRules(dist).join("\n");
  if (pages) rules._redirects = [rules._redirects, pages].filter(Boolean).join("\n");
  const manifest = assetManifest(dist, ["/_headers", "/_redirects"]);
  const pathOf = new Map(Object.entries(manifest).map(([path, { hash }]) => [hash, path]));
  step("Checking which files changed");
  const session = (await cf(token, `${base}/scripts/${name}/assets-upload-session`, { method: "POST", body: JSON.stringify({ manifest }) })) as { jwt: string; buckets: string[][] };
  // With nothing new to upload the session token is already the completion token.
  let jwt = session.jwt;
  for (const [i, bucket] of session.buckets.entries()) {
    step(`Uploading files (${i + 1}/${session.buckets.length})`);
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

  step("Publishing the Worker");
  const metadata = {
    main_module: "worker.js",
    compatibility_date: "2026-01-01",
    bindings: [{ type: "assets", name: "ASSETS" }],
    tags: [TAG],
    assets: { jwt, config: { html_handling: "auto-trailing-slash", not_found_handling: existsSync(join(dist, "404.html")) ? "404-page" : "none", ...rules } },
  };
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  form.append("worker.js", new File([WORKER], "worker.js", { type: "application/javascript+module" }));
  await cf(token, `${base}/scripts/${name}`, { method: "PUT", body: form });
  await cf(token, `${base}/scripts/${name}/subdomain`, { method: "POST", body: JSON.stringify({ enabled: true, previews_enabled: false }) });
  return `https://${name}.${subdomain}.workers.dev`;
};
