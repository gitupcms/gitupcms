/**
 * Builds each site template's home page into `public/demo/<id>/` so the install preview can
 * show the template's real page in an iframe and animate its live DOM. The default language
 * goes to `public/demo/<id>/index.html`, every other locale to `<locale>/index.html`.
 * Scripts are stripped (the preview drives the DOM itself), assets are referenced under
 * `/demo/<id>/` and copied next to the page.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readAstroConfig } from "../src/lib/configedit.ts";

const root = join(import.meta.dirname, "..");
const appsDir = join(root, "apps");
const demosDir = join(root, "public", "demo");
const ASSET_EXT = /\.(?:webp|png|jpe?g|gif|svg|ico|woff2?|ttf|otf|eot|mp4|webm|avif|json|txt|xml)$/i;

const apps = readdirSync(appsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(appsDir, d.name, "package.json")))
  // A test template (pagespeed-lab) is never offered, so it needs no demo.
  .filter((d) => !JSON.parse(readFileSync(join(appsDir, d.name, "package.json"), "utf8")).gitupcms?.test)
  .map((d) => d.name)
  .sort();

const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });

function ensureDeps(dir) {
  if (!existsSync(join(dir, "node_modules"))) {
    console.log(`  installing dependencies…`);
    sh("pnpm", ["install", "--frozen-lockfile"], dir);
  }
}

function prefixPath(path, base) {
  if (!path.startsWith("/") || path.startsWith("//")) return path;
  if (path === base || path.startsWith(`${base}/`)) return path;
  return `${base}${path}`;
}

function mapSrcset(value, base) {
  return value
    .split(",")
    .map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return "";
      const [url, ...rest] = trimmed.split(/\s+/);
      return [prefixPath(url, base), ...rest].join(" ");
    })
    .filter(Boolean)
    .join(", ");
}

function stripScripts(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<script\b[^>]*\/>/gi, "")
    .replace(/<link\b[^>]*\brel=["'](?:modulepreload|preload)["'][^>]*\bas=["']script["'][^>]*>/gi, "")
    .replace(/<link\b[^>]*\bas=["']script["'][^>]*\brel=["'](?:modulepreload|preload)["'][^>]*>/gi, "");
}

function rewritePaths(html, base) {
  const attrs = /\b(href|src|poster|action|imagesrcset|imageSrcSet|data-src|content)="([^"]*)"/g;
  return html.replace(attrs, (m, name, value) => {
    if (/^(?:srcset|imagesrcset|imageSrcSet)$/i.test(name)) return `${name}="${mapSrcset(value, base)}"`;
    if (name.toLowerCase() === "content") {
      const trimmed = value.trim();
      if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return m;
      return `${name}="${prefixPath(trimmed, base)}"`;
    }
    return `${name}="${prefixPath(value, base)}"`;
  }).replace(/\bsrcset="([^"]*)"/gi, (m, value) => `srcset="${mapSrcset(value, base)}"`).replace(/url\((['"]?)([^)'"]+)\1\)/g, (m, q, value) => {
    const next = prefixPath(value, base);
    return next === value ? m : `url(${q}${next}${q})`;
  });
}

function referencedAssets(html, base) {
  const paths = new Set();
  const add = (value) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    for (const [url] of trimmed.split(",").map((p) => p.trim().split(/\s+/))) {
      if (url?.startsWith(`${base}/`)) paths.add(url);
    }
  };
  const tagRe = /<(link|img|source|video|audio|embed|input|iframe|object)\b[^>]*>/gi;
  for (const [tag] of html.matchAll(tagRe)) {
    for (const [, name, value] of tag.matchAll(/\b(href|src|poster|srcset|data-src|imagesrcset|imageSrcSet)="([^"]*)"/gi)) {
      if (/srcset|imagesrcset/i.test(name)) add(value);
      else add(value);
    }
  }
  for (const [, , value] of html.matchAll(/url\((['"]?)([^)'"]+)\1\)/g)) add(value);
  return [...paths];
}

function processDemo(appId) {
  const base = `/demo/${appId}`;
  const appDir = join(appsDir, appId);
  const dist = join(appDir, "dist");
  console.log(`▸ ${appId}`);
  ensureDeps(appDir);
  sh("pnpm", ["run", "build", "--", `--base=${base}`], appDir);
  if (!existsSync(join(dist, "index.html"))) throw new Error(`${appId}: dist/index.html was not produced`);

  const configFile = ["mjs", "ts", "js", "mts"].map((ext) => `astro.config.${ext}`).find((f) => existsSync(join(appDir, f)));
  const i18n = configFile ? readAstroConfig(readFileSync(join(appDir, configFile), "utf8")).i18n : null;
  const locales = i18n?.locales.length ? i18n.locales : [];
  const defaultLocale = i18n?.defaultLocale || "en";
  const pages = [];
  for (const locale of locales.length ? locales : [defaultLocale]) {
    const source = locale === defaultLocale ? join(dist, "index.html") : join(dist, locale, "index.html");
    if (!existsSync(source)) {
      if (locale === defaultLocale) throw new Error(`${appId}: dist/index.html was not produced`);
      console.log(`  skip ${locale}: ${source} was not produced`);
      continue;
    }
    const target = locale === defaultLocale ? "index.html" : `${locale}/index.html`;
    pages.push({ locale, target, html: readFileSync(source, "utf8") });
  }

  const outDir = join(demosDir, appId);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  let htmlBytes = 0;
  const assetRefs = new Map();
  for (const page of pages) {
    let html = stripScripts(page.html);
    html = rewritePaths(html, base);
    page.html = html;
    htmlBytes += Buffer.byteLength(html);

    // Every root-relative path in the page must live under this demo's base, with no scripts left.
    const bad = [...html.matchAll(/\b(?:href|src|action|poster)="(\/[^"/][^"]*)"/g)].map((m) => m[1]).filter((u) => u !== base && !u.startsWith(`${base}/`));
    if (bad.length) throw new Error(`${appId} (${page.locale}): unprefixed paths: ${bad.slice(0, 5).join(", ")}`);
    if (/<script/i.test(html)) throw new Error(`${appId} (${page.locale}): script tag remained`);
    if (/\b(?:src|srcset)="https?:\/\//i.test(html)) throw new Error(`${appId} (${page.locale}): external resource left`);
    if (/url\(['"]?https?:\/\//i.test(html)) throw new Error(`${appId} (${page.locale}): external CSS url left`);
    if (!html.includes(`${base}/`)) throw new Error(`${appId} (${page.locale}): no ${base}/ paths in html`);
    for (const ref of referencedAssets(html, base)) {
      if (!assetRefs.has(ref)) assetRefs.set(ref, []);
      assetRefs.get(ref).push(page.locale);
    }
    const file = join(outDir, page.target);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  }

  let copied = 0;
  let bytes = 0;
  for (const [ref, locales] of assetRefs) {
    const rel = ref.slice(base.length + 1).split(/[?#]/)[0];
    if (!rel || /\.(?:js|mjs)$/i.test(rel)) continue;
    const source = join(dist, rel);
    const looksLikeAsset = ASSET_EXT.test(rel) || rel.includes("/_astro/") || rel.includes("/font/");
    if (!existsSync(source) || !statSync(source).isFile()) {
      if (looksLikeAsset && locales.includes(defaultLocale)) throw new Error(`${appId}: missing referenced asset ${ref} (${source})`);
      if (looksLikeAsset) console.log(`  warn: ${appId} (${locales.join(", ")}): missing asset ${ref}`);
      continue;
    }
    const target = join(outDir, rel);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(source, target);
    copied += 1;
    bytes += statSync(target).size;
  }

  const size = htmlBytes + bytes;
  console.log(`  ok: ${pages.length} locale pages (${pages.map((p) => p.locale).join(", ")}), ${copied} assets, html ${(htmlBytes / 1024).toFixed(0)} KB, total ${(size / 1024 / 1024).toFixed(2)} MB`);
  return { appId, pages: pages.length, copied, htmlBytes, bytes, size };
}

const results = [];
for (const appId of apps) results.push(processDemo(appId));
console.log("done:", results.map((r) => `${r.appId}=${(r.size / 1024 / 1024).toFixed(2)}MB`).join(" "));
