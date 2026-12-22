/**
 * Live preview on its own origin: `PREVIEW_HOST=https://*.preview.example.com` gives every site (and branch) a
 * subdomain where its pages run with their scripts (menus, carousels), proxied to its `astro dev` or preview URL.
 * Being another origin, the site's code can't read the CMS or call its API as the user (the middleware also refuses
 * API calls from other origins). The editor reads the page through a small bridge script (snapshots for editing).
 *
 * Access: the editor's frame opens /__gitupcms/enter with a short-lived signed token, which sets a cookie for that
 * subdomain only.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import { request as httpsRequest } from "node:https";
import { connect } from "node:net";

const ENTER_TTL = 5 * 60;
const COOKIE_TTL = 12 * 60 * 60;
const COOKIE = "gitupcms_preview";

const env = (name: string): string | undefined => process.env[name] || (import.meta as any).env?.[name] || undefined;

/** { scheme, suffix, port } of PREVIEW_HOST ("https://*.preview.example.com"), or null when it is off. */
const host = () => {
  const value = env("PREVIEW_HOST");
  const m = value && /^(https?):\/\/\*\.([a-z0-9.-]+(?::\d+)?)\/?$/i.exec(value);
  return m ? { scheme: m[1].toLowerCase(), suffix: m[2].toLowerCase() } : null;
};
export const livePreviewEnabled = () => Boolean(host() && env("BETTER_AUTH_SECRET"));

const sign = (value: string) => createHmac("sha256", `preview:${env("BETTER_AUTH_SECRET")}`).update(value).digest("base64url");
const signed = (value: string) => `${value}.${sign(value)}`;
/** The value of a `value.signature` string that is valid and not expired (value ends with `.exp`). */
export const verify = (token: string | undefined, id: string) => {
  const dot = token?.lastIndexOf(".") ?? -1;
  if (!token || dot < 0) return false;
  const value = token.slice(0, dot);
  const a = Buffer.from(token.slice(dot + 1)), b = Buffer.from(sign(value));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  const [tokenId, exp] = value.split(".");
  return tokenId === id && Number(exp) > Date.now() / 1000;
};

/** A site's subdomain label: stable, unguessable without the secret. */
export const previewId = (key: string) => sign(`id:${key}`).replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 20);

/** Where each subdomain goes (set every time the editor opens the page, so it follows astro dev restarts). */
const targets = ((globalThis as any).__gitupcmsPreviewTargets ??= new Map<string, string>()) as Map<string, string>;

/** Previews whose own cookies pass (a test copy people sign in to). */
const withCookies = ((globalThis as any).__gitupcmsPreviewCookies ??= new Set<string>()) as Set<string>;

/** The URL that opens `path` of the site's preview (`base`) in the editor's frame. */
export const enterUrl = (key: string, base: string, path: string, cookies = false) => {
  const h = host()!;
  const id = previewId(key);
  if (cookies) withCookies.add(id);
  targets.set(id, new URL(base).origin);
  const t = signed(`${id}.${Math.floor(Date.now() / 1000) + ENTER_TTL}`);
  return `${h.scheme}://${id}.${h.suffix}/__gitupcms/enter?t=${encodeURIComponent(t)}&to=${encodeURIComponent(path)}`;
};

/** The CMS's origin: the only page the bridge talks to. */
const cmsOrigin = () => new URL(env("BETTER_AUTH_URL") || "http://localhost:4321").origin;

// Runs in the preview page. Tells the editor which page is shown, and hands it a copy of the page (as it is now:
// open menus, scrolled carousels) for Selecting and Edit content, which work on that copy.
const BRIDGE = `(() => {
  const me = document.currentScript, cms = me && me.dataset.parent;
  if (!cms || window.parent === window) return;
  const send = (m) => parent.postMessage(Object.assign({ gitupcms: true }, m), cms);
  const page = () => send({ type: "page", path: location.pathname + location.search, title: document.title });
  addEventListener("DOMContentLoaded", page);
  for (const k of ["pushState", "replaceState"]) {
    const original = history[k];
    history[k] = function () { const r = original.apply(this, arguments); page(); return r; };
  }
  addEventListener("popstate", page);
  // Other sites open in a new tab: a framed site would only show its own page.
  addEventListener("click", (e) => {
    const a = e.target && e.target.closest && e.target.closest("a[href]");
    if (!a || e.defaultPrevented) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin && /^https?:$/.test(url.protocol)) { e.preventDefault(); open(url.href, "_blank", "noopener"); }
  }, true);
  addEventListener("message", (e) => {
    if (e.origin !== cms || e.source !== parent || !e.data || e.data.gitupcms !== "snapshot") return;
    const scrolled = [...document.querySelectorAll("*")].filter((el) => el.scrollLeft || el.scrollTop);
    scrolled.forEach((el) => el.setAttribute("data-gitupcms-scroll", el.scrollLeft + "," + el.scrollTop));
    const html = "<!doctype html>" + document.documentElement.outerHTML;
    scrolled.forEach((el) => el.removeAttribute("data-gitupcms-scroll"));
    send({ type: "snapshot", id: e.data.id, html, url: location.href, path: location.pathname + location.search, scrollY });
  });
})();`;

const message = (res: ServerResponse, status: number, text: string, refresh = false) => {
  res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(`<!doctype html><meta charset="utf-8">${refresh ? '<meta http-equiv="refresh" content="2">' : ""}<body style="font:14px system-ui;color:#888;display:grid;place-items:center;height:90vh;margin:0;text-align:center">${text}</body>`);
};

const cookieOf = (req: IncomingMessage) => req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1];

/** The subdomain's id and upstream origin, when the request is for a preview the caller may see. */
const resolve = (req: IncomingMessage) => {
  const h = host();
  const name = (req.headers.host ?? "").toLowerCase();
  if (!h || !name.endsWith(`.${h.suffix}`)) return null;
  const id = name.slice(0, -h.suffix.length - 1);
  return /^[a-z0-9]+$/.test(id) ? { id, target: targets.get(id) } : null;
};

// Upstream headers the browser must not get: cookies a site sets for a parent domain could reach the CMS.
const DROP = new Set(["set-cookie", "content-length", "content-encoding", "transfer-encoding", "connection", "keep-alive", "x-frame-options", "content-security-policy"]);

/** The site's own cookies, without ours. */
export const siteCookies = (header: string | undefined) => (header ?? "").split(/;\s*/).filter((c) => c && !c.startsWith(`${COOKIE}=`)).join("; ");
/** A cookie of a test copy stays on its own subdomain: never for a parent domain, and never one of ours. */
export const ownCookie = (cookie: string) => (cookie.trim().startsWith(`${COOKIE}=`) ? null : cookie.replace(/;\s*domain=[^;]*/gi, ""));

const proxy = (req: IncomingMessage, res: ServerResponse, target: string, cookies = false) => {
  const url = new URL(req.url ?? "/", target);
  const headers = { ...req.headers, host: url.host, "accept-encoding": "identity" } as Record<string, any>;
  delete headers.cookie; // the preview cookie is ours, not the site's
  // A form of the page itself keeps an origin (the copy's own, which it expects); any other page's is dropped, so the copy refuses it.
  const sameOrigin = cookies && req.headers.origin === `${host()!.scheme}://${req.headers.host}`;
  delete headers.origin;
  if (sameOrigin) headers.origin = url.origin;
  if (cookies) headers.cookie = siteCookies(req.headers.cookie);
  delete headers.referer;
  const upstream = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, { method: req.method, headers }, (up) => {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(up.headers)) if (!DROP.has(k)) out[k] = v;
    if (cookies) out["set-cookie"] = (up.headers["set-cookie"] ?? []).map(ownCookie).filter((c) => c !== null);
    out["content-security-policy"] = `frame-ancestors ${cmsOrigin()}`;
    out["access-control-allow-origin"] = cmsOrigin(); // fonts of the editing copy, which is on the CMS's origin
    if (!(up.headers["content-type"] ?? "").includes("text/html")) {
      res.writeHead(up.statusCode ?? 502, out);
      return void up.pipe(res);
    }
    const chunks: Buffer[] = [];
    up.on("data", (c) => chunks.push(c));
    up.on("end", () => {
      const tag = `<script src="/__gitupcms/bridge.js" data-parent="${cmsOrigin()}"></script>`;
      let html = Buffer.concat(chunks).toString("utf8");
      html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + tag) : tag + html;
      // astro dev builds absolute URLs (Astro.url: og:image, canonical) from its own address; the browser knows only this host.
      // shortcut: only HTML is rewritten, not CSS or JSON, upgrade if a site's styles name absolute URLs.
      if (req.headers.host && /^(localhost|127\.0\.0\.1)$/.test(url.hostname)) html = html.replaceAll(url.origin, `${host()!.scheme}://${req.headers.host}`);
      out["cache-control"] = "no-store";
      res.writeHead(up.statusCode ?? 502, out);
      res.end(html);
    });
  });
  upstream.on("error", () => (res.headersSent ? res.destroy() : message(res, 502, "The preview server isn't answering. Reload the preview.")));
  req.pipe(upstream);
};

const handle = (req: IncomingMessage, res: ServerResponse) => {
  const preview = resolve(req);
  if (!preview) return message(res, 404, "Unknown preview.");
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname === "/__gitupcms/bridge.js") {
    res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" });
    return void res.end(BRIDGE);
  }
  if (url.pathname === "/__gitupcms/enter") {
    if (!verify(url.searchParams.get("t") ?? undefined, preview.id)) return message(res, 403, "This preview link expired. Reload the preview in Gitupcms.");
    const to = (url.searchParams.get("to") || "/").replace(/^\/*/, "/");
    const secure = host()!.scheme === "https" ? "; Secure" : "";
    res.writeHead(302, {
      location: to,
      "set-cookie": `${COOKIE}=${signed(`${preview.id}.${Math.floor(Date.now() / 1000) + COOKIE_TTL}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${COOKIE_TTL}${secure}`,
      "cache-control": "no-store",
    });
    return void res.end();
  }
  // Fonts load in CORS mode, without cookies, from the editing copy. shortcut: anyone with the (secret) subdomain gets its fonts.
  const font = /\.(woff2?|ttf|otf)$/i.test(url.pathname);
  if (!font && !verify(cookieOf(req), preview.id)) return message(res, 403, "Open this preview from Gitupcms.");
  if (!preview.target) return message(res, 503, "Starting the preview…", true);
  proxy(req, res, preview.target, withCookies.has(preview.id));
};

/** Starts the proxy once per process, on PREVIEW_PROXY_PORT (default 4322), for the reverse proxy in front. */
export const startPreviewProxy = () => {
  if (!livePreviewEnabled() || (globalThis as any).__gitupcmsPreviewProxy) return;
  const server = createServer(handle);
  // Vite's hot reload: a WebSocket to astro dev.
  server.on("upgrade", (req, socket, head) => {
    const preview = resolve(req);
    if (!preview?.target || !verify(cookieOf(req), preview.id) || !preview.target.startsWith("http:")) return void socket.destroy();
    const t = new URL(preview.target);
    const up = connect(Number(t.port) || 80, t.hostname, () => {
      const lines = [`${req.method} ${req.url} HTTP/1.1`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const k = req.rawHeaders[i].toLowerCase();
        if (k === "cookie" || k === "origin") continue;
        lines.push(`${req.rawHeaders[i]}: ${k === "host" ? t.host : req.rawHeaders[i + 1]}`);
      }
      up.write(lines.join("\r\n") + "\r\n\r\n");
      if (head.length) up.write(head);
      up.pipe(socket).pipe(up);
    });
    up.on("error", () => socket.destroy());
    socket.on("error", () => up.destroy());
  });
  server.on("error", (e) => console.error("Preview proxy:", e.message));
  server.listen(Number(env("PREVIEW_PROXY_PORT") || 4322), env("PREVIEW_PROXY_BIND") || "127.0.0.1");
  (globalThis as any).__gitupcmsPreviewProxy = server;
};
