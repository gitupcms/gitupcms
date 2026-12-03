// In-browser page renderer for the AI Editor's instant preview. Bundled into public/instant/renderer.js and run inside
// a sandboxed, opaque-origin iframe (src/lib/instant.ts), so the site's own code never runs with the CMS's cookies.
// It compiles .astro files with Astro's compiler (WASM), strips TypeScript with sucrase, links modules as blob URLs,
// renders the page with Astro's own server runtime, then builds Tailwind from the classes in the HTML.
import * as runtime from "astro/runtime/server/index.js";
import { Slots } from "../node_modules/astro/dist/core/render/slots.js";
import * as compiler from "@astrojs/compiler";
import { transform as sucrase } from "sucrase";
import { compile as compileTailwind } from "tailwindcss";
import { z } from "astro/zod";
import { parse as parseYaml } from "yaml";
import { marked } from "marked";
import { braceArrowExports, rawTextSlots, exportTarget, globMatcher, pageRoutes, STYLE_CONDITIONS } from "../src/lib/instant-paths";
import twIndex from "tailwindcss/index.css?raw";
import twPreflight from "tailwindcss/preflight.css?raw";
import twTheme from "tailwindcss/theme.css?raw";
import twUtilities from "tailwindcss/utilities.css?raw";

// The package's types describe its Node entry; the browser entry (what Vite bundles) also has initialize().
const { transform } = compiler;
const { initialize } = compiler as unknown as { initialize: (o: { wasmURL: string }) => Promise<void> };

export type RenderRequest = {
  /** The page to render, e.g. `/en/about/`. */
  pathname: string;
  /** Text source files by repo path (src/**, package.json, astro.config.*), with unsaved AI edits already applied. */
  files: Record<string, string>;
  /** Every file path in the repo, for globs and public/ assets. */
  paths: string[];
  /** Absolute URL prefix that serves a repo file: `${raw}${encodeURIComponent(path)}`. */
  raw: string;
};

const CDN = "https://cdn.jsdelivr.net/npm";
const DATA = "https://data.jsdelivr.com/v1/packages/npm";
const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|ico)$/i;
const TAILWIND: Record<string, string> = { tailwindcss: twIndex, "tailwindcss/index.css": twIndex, "tailwindcss/preflight": twPreflight, "tailwindcss/preflight.css": twPreflight, "tailwindcss/theme": twTheme, "tailwindcss/theme.css": twTheme, "tailwindcss/utilities": twUtilities, "tailwindcss/utilities.css": twUtilities };

export const boot = async (wasm: ArrayBuffer) => {
  await initialize({ wasmURL: URL.createObjectURL(new Blob([wasm], { type: "application/wasm" })) });
};

// ---- Remote fetches (packages), cached for the life of the frame ----
const remote = new Map<string, Promise<string>>();
const fetchText = (url: string) => {
  if (!remote.has(url))
    remote.set(
      url,
      fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${r.status} ${url}`)))).catch((e) => (remote.delete(url), Promise.reject(e))),
    );
  return remote.get(url)!;
};
const fetchJson = async (url: string) => JSON.parse(await fetchText(url));

const blobs = new Map<string, string>();
const blobUrl = (code: string) => {
  let url = blobs.get(code);
  if (!url) blobs.set(code, (url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }))));
  return url;
};

// ---- npm packages ----
type Pkg = { name: string; version: string; json: any; files: Set<string> };
const packages = new Map<string, Promise<Pkg>>();
const loadPackage = (name: string, range: string) => {
  const key = `${name}@${range}`;
  if (!packages.has(key))
    packages.set(
      key,
      (async () => {
        const { version } = await fetchJson(`${DATA}/${name}/resolved?specifier=${encodeURIComponent(range)}`);
        if (!version) throw new Error(`No version of ${name} matches ${range}.`);
        const [json, listing] = await Promise.all([fetchJson(`${CDN}/${name}@${version}/package.json`), fetchJson(`${DATA}/${name}@${version}?structure=flat`)]);
        return { name, version, json, files: new Set<string>(listing.files.map((f: { name: string }) => f.name)) };
      })(),
    );
  return packages.get(key)!;
};
const pkgOfUrl = (url: string) => url.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/((?:@[^/]+\/)?[^/@]+)@([^/]+)/);

const EXTS = ["", ".ts", ".js", ".mjs", ".astro", ".tsx", ".jsx", "/index.ts", "/index.js", "/index.mjs"];
const probe = (has: (p: string) => boolean, path: string) => EXTS.map((e) => path + e).find(has) ?? null;
const splitBare = (spec: string) => {
  const parts = spec.split("/");
  const n = spec.startsWith("@") ? 2 : 1;
  return { name: parts.slice(0, n).join("/"), sub: parts.slice(n).join("/") };
};

// ---- Per-render state ----
type Ctx = RenderRequest & {
  has: Set<string>;
  sitePkg: any;
  config: { fonts?: any[]; site?: string; base?: string; i18n?: any; trailingSlash?: string };
  css: Set<string>;
  styles: string[];
  modules: Map<string, Promise<string>>;
  content?: Promise<Record<string, any>>;
};
let ctx: Ctx;
const rawUrl = (path: string) => ctx.raw + encodeURIComponent(path);
const dirOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);
const joinPath = (dir: string, rel: string) => {
  const out: string[] = [];
  for (const s of (dir + rel).split("/")) s === ".." ? out.pop() : s !== "." && out.push(s);
  return out.join("/");
};

// ---- Virtual modules: Astro features that need the full build, re-made for the preview ----
const component = (fn: (result: any, props: any, slots: any) => any) => runtime.createComponent(fn);
const imgSrc = (src: any) => (typeof src === "string" ? src : src?.src ?? "");
const IMAGE_ONLY = ["widths", "densities", "quality", "format", "layout", "fit", "position", "priority", "inferSize", "formats", "pictureAttributes", "fallbackFormat"];
const Image = component((_r, props) => {
  const attrs = { ...props, src: imgSrc(props.src), width: (props.width ?? props.src?.width) || undefined, height: (props.height ?? props.src?.height) || undefined, loading: props.loading ?? "lazy", decoding: props.decoding ?? "async" };
  for (const k of IMAGE_ONLY) delete attrs[k];
  return runtime.render`<img${runtime.spreadAttributes(attrs)}>`;
});
const Empty = component(() => runtime.render``);
/** <Font cssVariable>: @font-face rules from astro.config `fonts` (local files through the CMS, others from Google Fonts). */
const fontCss = (cssVariable: string) => {
  const font = ((ctx.config as any).fonts ?? []).find((f: any) => f.cssVariable === cssVariable);
  if (!font) return "";
  const family = JSON.stringify(font.name);
  const vars = `:root{${cssVariable}:${family},${(font.fallbacks ?? ["sans-serif"]).join(",")}}`;
  if (font.provider?.provider !== "local")
    return `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(font.name)}:wght@${String(font.weights?.join?.(";") ?? "400").replace(/ /g, "..")}&display=swap"><style>${vars}</style>`;
  const faces = (font.options?.variants ?? []).flatMap((v: any) =>
    [].concat(v.src ?? []).map((src: any) => {
      const path = joinPath("", String(src.url ?? src).replace(/^\.\//, ""));
      const range = v.unicodeRange ? `unicode-range:${[].concat(v.unicodeRange).join(",")};` : "";
      return `@font-face{font-family:${family};src:url(${JSON.stringify(rawUrl(path))});font-weight:${v.weight ?? "normal"};font-style:${v.style ?? "normal"};font-display:swap;${range}}`;
    }),
  );
  return `<style>${faces.join("")}${vars}</style>`;
};
const iconCache = new Map<string, Promise<string>>();
const Icon = component(async (_r, props) => {
  const { name = "", size, width, height, title, ...attrs } = props;
  const [set, icon] = String(name).split(":");
  const url = `https://api.iconify.design/${set}/${icon}.svg`;
  if (!iconCache.has(url)) iconCache.set(url, fetchText(url).catch(() => "<svg></svg>"));
  const svg = (await iconCache.get(url)!).replace(/\swidth="[^"]*"|\sheight="[^"]*"/g, "");
  const open = svg.indexOf(">");
  const extra = runtime.spreadAttributes({ ...attrs, width: width ?? size ?? "1em", height: height ?? size ?? "1em", "data-icon": name });
  return runtime.render`${runtime.unescapeHTML(svg.slice(0, open))}${extra}${runtime.unescapeHTML(svg.slice(open, open + 1) + (title ? `<title>${title}</title>` : "") + svg.slice(open + 1))}`;
});

/** Collections from src/content.config.ts, loaded through the same pipeline. */
const loadContent = () =>
  (ctx.content ??= (async () => {
    const config = ["src/content.config.ts", "src/content.config.js", "src/content.config.mjs", "src/content/config.ts"].find((p) => ctx.has.has(p));
    if (!config) return {};
    const mod = await import(/* @vite-ignore */ await moduleUrl(config, []));
    const out: Record<string, any[]> = {};
    for (const [name, def] of Object.entries<any>(mod.collections ?? {})) out[name] = await loadCollection(name, def);
    return out;
  })());
const parseEntry = (path: string, text: string) => {
  if (/\.json$/.test(path)) return { data: JSON.parse(text), body: undefined };
  if (/\.ya?ml$/.test(path)) return { data: parseYaml(text) ?? {}, body: undefined };
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  return { data: m ? (parseYaml(m[1]) ?? {}) : {}, body: m ? text.slice(m[0].length) : text };
};
const loadCollection = async (name: string, def: any) => {
  const loader = def?.loader;
  let raw: { id: string; path: string; data: any; body?: string }[] = [];
  if (loader?.kind === "glob") {
    const base = joinPath("", String(loader.base ?? ".").replace(/^\.\//, "")).replace(/\/$/, "");
    const match = globMatcher(([] as string[]).concat(loader.pattern));
    raw = ctx.paths
      .filter((p) => p.startsWith(`${base}/`) && match(p.slice(base.length + 1)))
      .map((p) => {
        const { data, body } = parseEntry(p, ctx.files[p] ?? "");
        // shortcut: ids are the path without its extension, not github-slugger'd like Astro's; fine for slug-like file names.
        const id = typeof data.slug === "string" ? data.slug : p.slice(base.length + 1).replace(/\.[^/.]+$/, "").replace(/\/index$/, "");
        return { id, path: p, data, body };
      });
  } else if (loader?.kind === "file") {
    const path = joinPath("", String(loader.path).replace(/^\.\//, ""));
    const data = parseEntry(path, ctx.files[path] ?? "{}").data;
    raw = (Array.isArray(data) ? data.map((d) => [d.id ?? d.slug, d]) : Object.entries(data)).map(([id, d]: any) => ({ id: String(id), path, data: d }));
  } else if (loader) throw new Error(`The instant preview can't run the "${name}" collection's custom loader.`);
  const schema = typeof def.schema === "function" ? def.schema({ image: () => z.any() }) : def.schema;
  return Promise.all(
    raw.map(async (e) => {
      const parsed = schema ? await schema.safeParseAsync(e.data) : { success: true, data: e.data };
      if (!parsed.success) throw new Error(`${e.path} doesn't match the "${name}" schema: ${parsed.error.issues.map((i: any) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
      return { id: e.id, collection: name, data: parsed.data, body: e.body, filePath: e.path, rendered: undefined };
    }),
  );
};

const VIRTUAL: Record<string, () => Record<string, unknown>> = {
  // createMetadata only feeds the build's script/style bookkeeping.
  "astro/compiler-runtime": () => ({ ...runtime, createMetadata: () => ({}) }),
  "astro/runtime/server/index.js": () => runtime,
  "astro:content": () => ({
    defineCollection: (c: unknown) => c,
    reference: (collection: string) => z.string().transform((id) => ({ collection, id })),
    z,
    getCollection: async (name: string, filter?: (e: any) => unknown) => {
      const all = (await loadContent())[name] ?? [];
      return filter ? all.filter(filter) : all;
    },
    getEntry: async (a: any, b?: string) => {
      const [name, id] = typeof a === "string" ? [a, b] : [a.collection, a.id ?? a.slug];
      return ((await loadContent())[name] ?? []).find((e: any) => e.id === id);
    },
    getEntries: async (refs: any[]) => Promise.all(refs.map(async (r) => ((await loadContent())[r.collection] ?? []).find((e: any) => e.id === r.id))),
    render: async (entry: any) => {
      const html = /\.mdx$/.test(entry.filePath ?? "") ? "" : await marked.parse(entry.body ?? "");
      return { Content: component(() => runtime.render`${runtime.unescapeHTML(html)}`), headings: [], remarkPluginFrontmatter: {} };
    },
  }),
  "astro/loaders": () => ({ glob: (o: any) => ({ kind: "glob", ...o }), file: (path: string) => ({ kind: "file", path }) }),
  "astro/zod": () => ({ z, default: z }),
  "astro:schema": () => ({ z }),
  zod: () => ({ z, default: z }),
  "astro:assets": () => ({
    Image,
    Picture: Image,
    Font: component((_r, { cssVariable }) => runtime.render`${runtime.unescapeHTML(fontCss(cssVariable))}`),
    getImage: async (o: any) => ({ src: imgSrc(o.src), attributes: {}, options: o, srcSet: { values: [], attribute: "" } }),
    inferRemoteSize: async () => ({}),
  }),
  "astro:config/client": () => ctx.config,
  "astro:config/server": () => ctx.config,
  "astro:transitions": () => ({ ClientRouter: Empty, ViewTransitions: Empty, fade: () => ({}), slide: () => ({}) }),
  "astro-icon/components": () => ({ Icon }),
};
(globalThis as any).__gitupcmsVirtual = (name: string) => VIRTUAL[name]();
const virtualUrl = (name: string) => {
  const keys = Object.keys(VIRTUAL[name]()).filter((k) => k !== "default" && /^[A-Za-z_$][\w$]*$/.test(k));
  // The getter reads the current render's values (config, content) when the module is first evaluated.
  return blobUrl(`const m = globalThis.__gitupcmsVirtual(${JSON.stringify(name)});\nexport const { ${keys.join(", ")} } = m;\nexport default m.default;`);
};

const expandGlobs = async (code: string, id: string, chain: string[]) => {
  const head: string[] = [];
  let n = 0;
  const calls = [...code.matchAll(/import\.meta\.glob\s*\(\s*((?:'[^']*'|"[^"]*"|`[^`]*`|\[[^\]]*\]))\s*(?:,\s*(\{[^)]*\}))?\s*\)/g)];
  for (const call of calls.reverse()) {
    const patterns: string[] = [].concat(new Function(`return ${call[1]}`)());
    const opts = call[2] ?? "";
    const eager = /eager\s*:\s*true/.test(opts);
    const pick = opts.match(/import\s*:\s*['"]([\w$]+)['"]/)?.[1];
    const rel = (p: string) => (p.startsWith("/") ? p.slice(1) : joinPath(dirOf(id), p.replace(/^!/, "")));
    const match = globMatcher(patterns.map((p) => (p.startsWith("!") ? `!${rel(p.slice(1))}` : rel(p))));
    const entries: string[] = [];
    for (const path of ctx.paths.filter(match)) {
      const key = JSON.stringify(patterns[0].startsWith("/") ? `/${path}` : `./${path.slice(dirOf(id).length)}`);
      if (eager) {
        const name = `__glob${n++}`;
        head.push(`import * as ${name} from ${JSON.stringify(await moduleUrl(path, chain))};`);
        entries.push(`${key}: ${pick ? `${name}[${JSON.stringify(pick)}]` : name}`);
      } else entries.push(`${key}: () => globalThis.__gitupcmsImport(${JSON.stringify(path)})${pick ? `.then((m) => m[${JSON.stringify(pick)}])` : ""}`);
    }
    code = code.slice(0, call.index) + `({ ${entries.join(", ")} })` + code.slice(call.index! + call[0].length);
  }
  return head.join("\n") + "\n" + code;
};
(globalThis as any).__gitupcmsImport = async (path: string) => import(/* @vite-ignore */ await moduleUrl(path, []));

// ---- Module pipeline ----
const IMPORT = /(\bimport\s*(?:[\w$*{}\s,]+?\s*from\s*)?|\bexport\s*(?:\*(?:\s*as\s+[\w$]+)?|\{[^}]*\})\s*from\s*|\bimport\s*\(\s*)(['"])([^'"\n]+)\2/g;

/** Source of a module id: a repo path or a jsDelivr URL. */
const sourceOf = async (id: string) => {
  if (id.startsWith("https://")) return fetchText(id);
  const text = ctx.files[id];
  if (text == null) throw new Error(`${id} is not in the repo (or is too large for the instant preview).`);
  return text;
};

const transforms = new Map<string, ReturnType<typeof transform>>();
const remoteModules = new Map<string, Promise<string>>();
const toModule = (id: string): Promise<string> => {
  if (!id.startsWith("https://") || /\.astro$/.test(id)) return compileModule(id);
  if (!remoteModules.has(id)) remoteModules.set(id, compileModule(id).catch((e) => (remoteModules.delete(id), Promise.reject(e))));
  return remoteModules.get(id)!;
};
const compileModule = async (id: string): Promise<string> => {
  const [path, query] = id.split("?");
  const shown = path.startsWith("https://") ? new URL(path).pathname : path;
  if (query === "raw") return `export default ${JSON.stringify(await sourceOf(path))};`;
  if (IMAGE.test(path) || query === "url") {
    const src = path.startsWith("https://") ? path : rawUrl(path);
    return query === "url" ? `export default ${JSON.stringify(src)};` : `export default ${JSON.stringify({ src, width: 0, height: 0, format: path.split(".").pop() })};`;
  }
  if (/\.(css|scss|sass|less)$/.test(path)) {
    if (!path.startsWith("https://")) ctx.styles.push(path);
    return "export {};";
  }
  const text = await sourceOf(path);
  if (/\.json$/.test(path)) return `export default ${text};`;
  if (/\.(md|mdx)$/.test(path)) {
    const { data, body } = parseEntry(path, text);
    const html = await marked.parse(body ?? "");
    return `import { createComponent, render, unescapeHTML } from "astro/compiler-runtime";\nexport const frontmatter = ${JSON.stringify(data)};\nconst Content = createComponent(() => render\`\${unescapeHTML(${JSON.stringify(html)})}\`);\nexport { Content };\nexport default Content;`;
  }
  if (/\.astro$/.test(path)) {
    if (/\sclient:(load|idle|visible|media|only)\b/.test(text)) throw new Error(`${shown} uses a client: island, which the instant preview can't hydrate.`);
    const key = `${shown}\0${text}`;
    if (!transforms.has(key)) transforms.set(key, transform(rawTextSlots(braceArrowExports(text)), {
      filename: shown,
      normalizedFilename: shown,
      internalURL: "astro/compiler-runtime",
      sourcemap: false,
      scopedStyleStrategy: "attribute",
      resultScopedSlot: true,
      // The same data-astro-source-file / -loc attributes `astro dev` adds: the editor's click-to-edit reads them.
      annotateSourceFile: !path.startsWith("https://"),
    }));
    const out = await transforms.get(key)!;
    const error = out.diagnostics.find((d) => d.severity === 1);
    if (error) throw new Error(`${shown}:${error.location?.line ?? 0}: ${error.text}`);
    for (const css of out.css) ctx.css.add(css);
    // $$metadata lists the page's client scripts as strings; the preview runs none, and their imports would be fetched.
    const code = out.code
      .replace(/^import\s+["'][^"']*\?astro&type=(style|script)[^"']*["'];?$/gm, "")
      .replace(/^import \* as \$\$module\d+ from .*$/gm, "")
      .replace(/^export const \$\$metadata = \$\$createMetadata\([\s\S]*?\n(?=const \$\$|export default)/m, "");
    return sucrase(code, { transforms: ["typescript"], keepUnusedImports: false }).code;
  }
  return /\.(tsx?|mts|cts)$/.test(path) ? sucrase(text, { transforms: /x$/.test(path) ? ["typescript", "jsx"] : ["typescript"] }).code : text;
};

/** Where an import points: a module id to compile, or a URL to import as is (esm.sh, virtual modules). */
const resolve = async (spec: string, importer: string): Promise<{ id: string } | { url: string }> => {
  const [bare, query] = spec.split("?");
  if (VIRTUAL[bare]) return { url: virtualUrl(bare) };
  const suffix = query ? `?${query}` : "";
  if (/^(https?:\/\/|blob:|data:)/.test(bare)) return { url: spec };
  if (bare.startsWith(".") || bare.startsWith("/") || bare.startsWith("@/") || bare.startsWith("~/")) {
    if (importer.startsWith("https://") && !bare.startsWith("@/")) {
      const m = pkgOfUrl(importer)!;
      const pkg = await loadPackage(m[1], m[2]);
      const prefix = `${CDN}/${m[1]}@${m[2]}`;
      const target = new URL(bare, importer).href.slice(prefix.length);
      const found = probe((p) => pkg.files.has(p), target);
      if (!found) throw new Error(`Can't find ${spec} in ${m[1]}.`);
      return { id: prefix + found + suffix };
    }
    const path = bare.startsWith("@/") || bare.startsWith("~/") ? `src/${bare.slice(2)}` : bare.startsWith("/") ? bare.slice(1) : joinPath(dirOf(importer), bare);
    const found = probe((p) => ctx.has.has(p), path);
    if (!found) throw new Error(`${importer}: can't find "${spec}".`);
    return { id: found + suffix };
  }
  if (bare.startsWith("astro:") || bare === "astro" || bare.startsWith("astro/"))
    throw new Error(`${importer} imports "${bare}", which the instant preview doesn't support yet.`);
  if (bare.startsWith("node:")) throw new Error(`${importer} imports "${bare}", which only runs on a server.`);
  const { name, sub } = splitBare(bare);
  const owner = importer.startsWith("https://") ? pkgOfUrl(importer) : null;
  const ownerJson = owner ? (await loadPackage(owner[1], owner[2])).json : null;
  const deps = (j: any) => ({ ...j?.peerDependencies, ...j?.devDependencies, ...j?.dependencies });
  const range = deps(ctx.sitePkg)[name] ?? deps(ownerJson)[name] ?? "latest";
  const pkg = await loadPackage(name, range);
  const target = exportTarget(pkg.json, sub);
  const file = target && probe((p) => pkg.files.has(p), target.replace(/^\.?\/?/, "/"));
  if (!file) throw new Error(`Can't resolve "${spec}" in ${name}@${pkg.version}.`);
  // Plain JavaScript goes through esm.sh, which also handles CommonJS; source packages (.astro, .ts) are compiled here.
  if (/\.(c|m)?js$/.test(file)) return { url: `https://esm.sh/${name}@${pkg.version}${sub ? `/${sub}` : ""}?target=es2022` };
  return { id: `${CDN}/${name}@${pkg.version}${file}${suffix}` };
};

/** `export { default as X } from './x'` chains (icon barrels): which module really defines `name`. */
const traceExport = async (id: string, name: string, depth = 0): Promise<{ id: string; imported: string } | null> => {
  if (depth > 4 || !id.startsWith("https://") || !/\.(ts|js|mjs)$/.test(id)) return null;
  const text = (await toModule(id)).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const lines = text.split(/;|\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.every((l) => /^export\s*(\*|\{)[^]*from\s*['"]/.test(l) || /^"use strict"$/.test(l))) return depth ? { id, imported: name } : null;
  for (const l of lines) {
    const m = l.match(/^export\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/);
    const hit = m?.[1].split(",").map((s) => s.trim().split(/\s+as\s+/)).find(([a, b]) => (b ?? a) === name);
    if (m && hit) {
      const r = await resolve(m[2], id);
      return "id" in r ? ((await traceExport(r.id, hit[0], depth + 1)) ?? { id: r.id, imported: hit[0] }) : null;
    }
  }
  for (const l of lines) {
    const m = l.match(/^export\s*\*\s*from\s*['"]([^'"]+)['"]/);
    if (!m) continue;
    const r = await resolve(m[1], id);
    if (!("id" in r)) continue;
    const text2 = await toModule(r.id);
    if (new RegExp(`\\b${name}\\b`).test(text2)) {
      const found = await traceExport(r.id, name, depth + 1);
      if (found) return found;
    }
  }
  return null;
};

const linkImports = async (code: string, id: string, chain: string[]) => {
  // Comments blanked out (same length, so indexes still match): JSDoc examples often show import lines.
  const masked = code.replace(/\/\*[\s\S]*?\*\/|(?<![:"'\\\w])\/\/.*$/gm, (c) => c.replace(/[^\n]/g, " "));
  const matches = [...masked.matchAll(IMPORT)];
  const replacements = await Promise.all(
    matches.map(async ([whole, head, , spec]) => {
      // A dynamic import that doesn't resolve may be inside an inline <script> of the template: leave it alone.
      const r = head.includes("(") ? await resolve(spec, id).catch(() => null) : await resolve(spec, id);
      if (!r) return whole;
      const named = head.match(/^import\s*\{([^}]*)\}\s*from\s*$/);
      if (!named || !("id" in r) || !r.id.startsWith("https://")) return `${head}${JSON.stringify("id" in r ? await moduleUrl(r.id, chain) : r.url)}`;
      // Import single files from icon barrels instead of evaluating every icon.
      const parts = await Promise.all(
        named[1].split(",").map((s) => s.trim()).filter(Boolean).map(async (s) => {
          const [imported, local = imported] = s.split(/\s+as\s+/);
          const t = await traceExport(r.id, imported);
          return `import { ${t ? t.imported : imported} as ${local} } from ${JSON.stringify(await moduleUrl(t ? t.id : r.id, chain))}`;
        }),
      );
      return parts.join(";\n");
    }),
  );
  let out = "";
  let last = 0;
  matches.forEach((m, i) => {
    out += code.slice(last, m.index) + replacements[i];
    last = m.index! + m[0].length;
  });
  return out + code.slice(last);
};

/** Blob URL of a compiled module and everything it imports. */
const moduleUrl = (id: string, chain: string[]): Promise<string> => {
  // shortcut: circular imports between files aren't supported (blob modules need their dependencies first); rare in Astro sites.
  if (chain.includes(id)) return Promise.reject(new Error(`Circular import: ${[...chain, id].join(" → ")}`));
  if (!ctx.modules.has(id))
    ctx.modules.set(
      id,
      (async () => {
        let code = await toModule(id).catch((e: Error) => {
          // Syntax errors from sucrase don't name the file.
          throw e.message.includes(id) ? e : new Error(`${id}: ${e.message}`);
        });
        code = code.replace(/\bimport\.meta\.env\b/g, "globalThis.__gitupcmsEnv");
        if (code.includes("import.meta.glob")) code = await expandGlobs(code, id, [...chain, id]);
        return blobUrl(await linkImports(code, id, [...chain, id]));
      })(),
    );
  return ctx.modules.get(id)!;
};

const findPage = async (pathname: string) => {
  const clean = "/" + pathname.split(/[?#]/)[0].replace(/^\/+|\/+$/g, "");
  for (const route of pageRoutes(ctx.paths)) {
    const m = (clean === "/" ? "" : clean).match(route.re) ?? (clean === "/" ? "".match(route.re) : null);
    if (!m) continue;
    const params = Object.fromEntries(route.names.map((n, i) => [n, m[i + 1] ? decodeURIComponent(m[i + 1]) : undefined]));
    const mod = await import(/* @vite-ignore */ await moduleUrl(route.file, []));
    if (!route.names.length) return { route, mod, params, props: {} };
    if (typeof mod.getStaticPaths !== "function") continue;
    const list = (await mod.getStaticPaths({ paginate: () => [] })).flat();
    const hit = list.find((e: any) => route.names.every((n) => String(e.params?.[n] ?? "") === String(params[n] ?? "")));
    if (hit) return { route, mod, params, props: hit.props ?? {} };
  }
  return null;
};

// ---- Rendering ----
const readConfig = (files: Record<string, string>) => {
  const text = Object.entries(files).find(([p]) => /^astro\.config\.(mjs|js|ts|mts)$/.test(p))?.[1] ?? "";
  const literal = (key: string) => {
    const i = text.search(new RegExp(`\\b${key}\\s*:`));
    if (i < 0) return undefined;
    const from = text.indexOf(":", i) + 1;
    const rest = text.slice(from).trimStart();
    if (/^["'`]/.test(rest)) return rest.match(/^(["'`])(.*?)\1/)?.[2];
    if (!/^[{[]/.test(rest)) return undefined;
    let depth = 0;
    for (let j = 0; j < rest.length; j++) {
      depth += "{[".includes(rest[j]) ? 1 : "}]".includes(rest[j]) ? -1 : 0;
      if (!depth)
        try {
          // fontProviders.local() and friends become { provider: "local" }.
          return new Function("fontProviders", `return (${rest.slice(0, j + 1)})`)(new Proxy({}, { get: (_, provider) => () => ({ provider }) }));
        } catch {
          return undefined;
        }
    }
  };
  return { fonts: literal("fonts"), site: literal("site"), base: literal("base") ?? "/", i18n: literal("i18n"), trailingSlash: literal("trailingSlash") ?? "ignore", build: { format: "directory" } };
};

const localeOf = (pathname: string, i18n: any) => {
  const codes: string[] = (i18n?.locales ?? []).map((l: any) => (typeof l === "string" ? l : l.path));
  const first = pathname.split("/")[1];
  return codes.includes(first) ? first : i18n?.defaultLocale;
};

const renderOnce = async (pathname: string) => {
  // An unknown address shows the site's 404 page, as the built site would.
  const page = (await findPage(pathname)) ?? (await findPage("/404"));
  if (!page) throw new Error(`No page in src/pages renders ${pathname}.`);
  const url = new URL(pathname, ctx.config.site ?? "http://localhost");
  const request = new Request(url);
  const routePattern = "/" + page.route.file.slice("src/pages/".length).replace(/\.astro$/, "").replace(/(^|\/)index$/, "");
  const currentLocale = localeOf(pathname, ctx.config.i18n);
  const cookies = { get: () => undefined, has: () => false, set() {}, delete() {}, merge() {}, headers: () => [] };
  const result: any = {
    base: ctx.config.base,
    userAssetsBase: "",
    cancelled: false,
    clientDirectives: new Map(),
    inlinedScripts: new Map(),
    componentMetadata: new Map(),
    compressHTML: false,
    cookies,
    links: new Set(),
    params: page.params,
    partial: false,
    pathname,
    renderers: [],
    resolve: async (s: string) => s,
    response: { status: 200, statusText: "OK", headers: new Headers() },
    request,
    scripts: new Set(),
    styles: new Set(),
    actionResult: undefined,
    getServerIslandNameMap: async () => new Map(),
    key: Promise.resolve(undefined),
    trailingSlash: ctx.config.trailingSlash,
    _metadata: {
      hasHydrationScript: false,
      rendererSpecificHydrationScripts: new Set(),
      hasRenderedHead: false,
      renderedScripts: new Set(),
      hasDirectives: new Set(),
      hasRenderedServerIslandRuntime: false,
      headInTree: false,
      extraHead: [],
      extraStyleHashes: [],
      extraScriptHashes: [],
      propagators: new Set(),
      routeHasPropagation: false,
      pendingSlotEvaluations: [],
      templateDepth: 0,
    },
    cspDestination: "meta",
    shouldInjectCspMetaTags: false,
    cspAlgorithm: "SHA-256",
    directives: [],
    scriptHashes: [],
    scriptResources: [],
    styleHashes: [],
    styleResources: [],
    isStrictDynamic: false,
    scriptDirective: { resources: [], hashes: [], strictDynamic: false },
    styleDirective: { resources: [], hashes: [] },
  };
  result.createAstro = (props: any, slots: any) => ({
    props,
    slots: new Slots(result, slots, console as any),
    url,
    site: ctx.config.site ? new URL(ctx.config.site) : undefined,
    generator: "Astro",
    params: page.params,
    request,
    cookies,
    locals: {},
    currentLocale,
    preferredLocale: undefined,
    preferredLocaleList: [],
    routePattern,
    originPathname: url.pathname,
    isPrerendered: true,
    response: result.response,
    redirect: (to: string, status = 302) => new Response(null, { status, headers: { Location: to } }),
    rewrite: () => Promise.reject(new Error("Astro.rewrite() needs the full preview.")),
    getActionResult: () => undefined,
    callAction: () => Promise.reject(new Error("Actions need the full preview.")),
    csp: { insertDirective() {}, insertStyleResource() {}, insertStyleHash() {}, insertScriptResource() {}, insertScriptHash() {} },
  });
  return runtime.renderToString(result, page.mod.default, page.props, {}, true) as Promise<string | Response>;
};

/** Tailwind (and any other CSS) the page imports, built for the classes the HTML uses. */
const buildCss = async (html: string) => {
  const candidates = new Set<string>();
  for (const m of html.matchAll(/\sclass="([^"]*)"/g)) for (const c of m[1].split(/\s+/)) c && candidates.add(c);
  const load = async (id: string, base: string) => {
    if (base === "tailwindcss" && id.startsWith("./")) id = `tailwindcss/${id.slice(2)}`;
    if (TAILWIND[id]) return { path: id, base: "tailwindcss", content: TAILWIND[id] };
    if (/^(\.|\/)/.test(id)) {
      if (base.startsWith("https://")) {
        const url = new URL(id, base.endsWith("/") ? base : `${base}/`).href;
        return { path: url, base: url.slice(0, url.lastIndexOf("/")), content: await fetchText(url) };
      }
      const path = id.startsWith("/") ? id.slice(1) : joinPath(base ? `${base}/` : "", id);
      return { path, base: dirOf(path).replace(/\/$/, ""), content: ctx.files[path] ?? "" };
    }
    const { name, sub } = splitBare(id);
    const deps = { ...ctx.sitePkg.devDependencies, ...ctx.sitePkg.dependencies };
    const pkg = await loadPackage(name, deps[name] ?? "latest");
    const target = exportTarget(pkg.json, sub, STYLE_CONDITIONS) ?? (sub ? `./${sub}` : pkg.json.style ?? "./index.css");
    const file = [target, `${target}.css`, `${target}/index.css`].map((t) => t.replace(/^\.?\/?/, "/")).find((t) => pkg.files.has(t));
    if (!file) throw new Error(`Can't find the stylesheet "${id}".`);
    const url = `${CDN}/${name}@${pkg.version}${file}`;
    return { path: url, base: url.slice(0, url.lastIndexOf("/")), content: await fetchText(url) };
  };
  const out: string[] = [];
  for (const path of [...new Set(ctx.styles)]) {
    const compiler = await compileTailwind(ctx.files[path] ?? "", {
      base: dirOf(path).replace(/\/$/, ""),
      loadStylesheet: load,
      loadModule: async (id: string) => {
        throw new Error(`The instant preview can't load the Tailwind plugin "${id}".`);
      },
    });
    out.push(compiler.build([...candidates]));
  }
  return out.join("\n") + "\n" + [...ctx.css].join("\n");
};

/** public/ files are served from the site root: point them at the repo through the CMS. */
const publicUrls = (text: string) =>
  text
    .replace(/(\s(?:src|href|poster|content)=")(\/[^"/][^"]*)"/g, (m, attr, url) => {
      const path = `public${decodeURI(url.split(/[?#]/)[0])}`;
      return ctx.has.has(path) ? `${attr}${rawUrl(path)}"` : m;
    })
    .replace(/(\ssrcset=")([^"]*)"/g, (_, attr, set: string) => `${attr}${set.split(",").map((part) => part.trim().replace(/^\/\S+/, (u) => (ctx.has.has(`public${u}`) ? rawUrl(`public${u}`) : u))).join(", ")}"`)
    .replace(/url\((['"]?)(\/[^'")]+)\1\)/g, (m, q, url) => (ctx.has.has(`public${url}`) ? `url(${q}${rawUrl(`public${url}`)}${q})` : m));

export const render = async (req: RenderRequest) => {
  ctx = {
    ...req,
    has: new Set(req.paths),
    sitePkg: JSON.parse(req.files["package.json"] ?? "{}"),
    config: readConfig(req.files),
    css: new Set(),
    styles: [],
    modules: new Map(),
  };
  (globalThis as any).__gitupcmsEnv = { DEV: true, PROD: false, MODE: "development", SSR: true, BASE_URL: ctx.config.base, SITE: ctx.config.site };
  let pathname = req.pathname;
  let out = await renderOnce(pathname);
  for (let hops = 0; out instanceof Response && hops < 3; hops++) {
    const to = out.headers.get("Location");
    if (!to) break;
    pathname = new URL(to, "http://x").pathname;
    out = await renderOnce(pathname);
  }
  if (out instanceof Response) throw new Error(`The page answered ${out.status} without HTML.`);
  const css = publicUrls(await buildCss(out));
  const head = `<meta name="gitupcms-path" content="${pathname.replace(/"/g, "&quot;")}"><style data-gitupcms-instant>${css.replace(/<\/style/gi, "<\\/style")}</style>`;
  const html = publicUrls(out.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""));
  return { pathname, html: /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + head) : head + html };
};
