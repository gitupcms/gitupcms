/**
 * Page settings (Pages → Edit): SEO, sharing, site search, schema and page code of each src/pages file.
 * They live in git, in one data file keyed by the page's route as Astro names it (`Astro.routePattern`);
 * the theme reads them with components/gitupcms/ (PageSeo, PageCode), shipped in the starter and added to
 * other sites by the setup below.
 */
import { addIntegration, editContentConfig } from "./configedit.ts";
import { balanced } from "./detect.ts";
import { canonicalFile, type SectionPaths } from "./route.ts";

export const PAGE_SETTINGS = "src/content/page-settings.json";
export const SETTINGS_COLLECTION = "pageSettings";
/** The theme reads page settings once this component is in the site (the starter, or after the setup pull request). */
export const SEO_COMPONENT = "src/components/gitupcms/PageSeo.astro";
/** Added by the setup; passed in `components` under this key. */
export const PUBLISH_WORKFLOW = ".github/workflows/gitupcms-publish.yml";

/**
 * The page-settings key of a src/pages file: "src/pages/[...locale]/about.astro" → "/[...locale]/about", Astro.routePattern
 * with translated section folders in English (`[services]` → services, `paths`: src/content/paths.json), as the theme reads it.
 */
export const routePattern = (path: string, paths?: SectionPaths) => {
  const segs = canonicalFile(path, paths).replace(/^src\/pages\/|\.(astro|md|mdx)$/g, "").split("/");
  if (segs.at(-1) === "index") segs.pop();
  return `/${segs.join("/")}`;
};

export type PageSettings = {
  title?: string;
  draft?: boolean;
  publishAt?: string;
  author?: string;
  seo?: { title?: string; description?: string; canonical?: string; noindex?: boolean };
  og?: { title?: string; description?: string; image?: string };
  search?: { exclude?: boolean; title?: string; description?: string; image?: string };
  schema?: string;
  head?: string;
  body?: string;
  /** Other languages of a page that serves several (`[...locale]`): their texts, by locale path. The keys above are the default language's. */
  translations?: Record<string, PageText>;
};

/** What a page says in one language; images, switches, schema and code are shared by all languages. */
export type PageText = { title?: string; seo?: { title?: string; description?: string; canonical?: string }; og?: { title?: string; description?: string }; search?: { title?: string; description?: string } };

const TEXT_SHAPE = { title: "string", seo: { title: "string", description: "string", canonical: "string" }, og: { title: "string", description: "string" }, search: { title: "string", description: "string" } } as const;
const LOCALE_KEY = /^[A-Za-z0-9_-]{1,35}$/;

const LIMITS: Record<string, number> = { schema: 20000, head: 20000, body: 20000, description: 1000 };

/** Settings as they go in the file: strings trimmed and length-checked, false and empty values dropped. Throws on bad input. */
export const cleanSettings = (v: unknown): PageSettings => {
  const clean = (value: unknown, shape: Record<string, "string" | "boolean" | Record<string, "string" | "boolean">>, at = ""): Record<string, unknown> => {
    if (value == null) return {};
    if (typeof value !== "object" || Array.isArray(value)) throw new Error(`Invalid page settings${at && ` (${at})`}.`);
    const out: Record<string, unknown> = {};
    for (const [key, kind] of Object.entries(shape)) {
      const x = (value as Record<string, unknown>)[key];
      if (x == null || x === "" || x === false) continue;
      if (typeof kind === "object") {
        const inner = clean(x, kind, key);
        if (Object.keys(inner).length) out[key] = inner;
      } else if (typeof x !== kind) throw new Error(`"${at ? `${at}.` : ""}${key}" must be a ${kind}.`);
      else if (kind === "string") {
        const text = (x as string).trim();
        if (text.length > (LIMITS[key] ?? 500)) throw new Error(`"${at ? `${at}.` : ""}${key}" is too long.`);
        if (text) out[key] = text;
      } else out[key] = true;
    }
    return out;
  };
  const out = clean(v, {
    title: "string",
    draft: "boolean",
    publishAt: "string",
    author: "string",
    seo: { title: "string", description: "string", canonical: "string", noindex: "boolean" },
    og: { title: "string", description: "string", image: "string" },
    search: { exclude: "boolean", title: "string", description: "string", image: "string" },
    schema: "string",
    head: "string",
    body: "string",
  }) as PageSettings;
  const translations = (v as { translations?: unknown } | null)?.translations;
  if (translations != null) {
    if (typeof translations !== "object" || Array.isArray(translations)) throw new Error("Invalid page settings (translations).");
    for (const [locale, text] of Object.entries(translations)) {
      if (!LOCALE_KEY.test(locale)) throw new Error(`"${locale}" is not a language.`);
      const t = clean(text, TEXT_SHAPE as never, locale) as PageText;
      if (Object.keys(t).length) (out.translations ??= {})[locale] = t;
    }
  }
  if (out.publishAt && Number.isNaN(Date.parse(out.publishAt))) throw new Error('"publishAt" is not a date.');
  if (out.schema) {
    try {
      JSON.parse(out.schema);
    } catch {
      throw new Error("Schema markup is not valid JSON.");
    }
  }
  return out;
};

const relative = (from: string, to: string) => {
  const a = from.split("/").slice(0, -1);
  const b = to.split("/");
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const up = a.slice(i).map(() => "..");
  return (up.length ? up : ["."]).concat(b.slice(i)).join("/");
};

/**
 * What a site that didn't start from the starter needs for page settings: the settings file and collection, the
 * sitemap filter, the gitupcms-seo integration, the scheduled-publish workflow and the gitupcms components in every
 * layout. No packages, so the site's lockfile stays valid.
 * `files`: current text of the content config, astro.config and the layouts (path → text).
 * shortcut: layouts are the .astro files with </head>.
 */
export const setupChanges = (files: Map<string, string>, components: Record<string, string>) => {
  const out = new Map<string, string>(Object.entries(components).map(([name, text]) => [`src/components/gitupcms/${name}`, text]));
  // Settings saved before the setup stay.
  if (!files.has(PAGE_SETTINGS)) out.set(PAGE_SETTINGS, "{}\n");

  const configPath = [...files.keys()].find((p) => /^src\/content(\.config|\/config)\.(m?[jt]s)$/.test(p)) ?? "src/content.config.ts";
  out.set(configPath, editContentConfig(files.get(configPath) ?? null, [{ name: SETTINGS_COLLECTION, kind: "file", file: PAGE_SETTINGS, fields: null }], []));

  // Drafts, noindex and later-published pages leave the sitemap: sitemap(x) becomes sitemap(withGitupcmsFilter(x)),
  // which keeps the site's own options and filter.
  const astroPath = [...files.keys()].find((p) => /^astro\.config\.(m?[jt]s|cjs)$/.test(p));
  const astro = astroPath ? files.get(astroPath) : undefined;
  const call = astro ? /\bsitemap\s*\(/.exec(astro) : null;
  const args = astro && call ? balanced(astro, call.index + call[0].length - 1) : null;
  if (astroPath && astro && call && args !== null && !astro.includes("sitemap-filter.mjs")) {
    const open = call.index + call[0].length;
    const text = `${astro.slice(0, open)}withGitupcmsFilter(${args.trim()})${astro.slice(open + args.length)}`;
    const imports = [...text.matchAll(/^import[^\n]*\n/gm)];
    const at = imports.length ? imports.at(-1)!.index! + imports.at(-1)![0].length : 0;
    out.set(astroPath, `${text.slice(0, at)}import { withGitupcmsFilter } from "./src/components/gitupcms/sitemap-filter.mjs";\n${text.slice(at)}`);
  } else if (!astro?.includes("sitemap-filter.mjs")) out.delete("src/components/gitupcms/sitemap-filter.mjs");

  // The gitupcms-seo integration keeps one of each SEO tag, PageSeo's (last in <head>) when both write it,
  // so the layout's own tags (by hand, astro-seo, …) stay untouched as the defaults.
  const config = astroPath && (out.get(astroPath) ?? astro);
  if (astroPath && config && !config.includes("gitupcms/seo.mjs")) {
    const text = addIntegration(config, "gitupcmsSeo()", `import gitupcmsSeo from "./src/components/gitupcms/seo.mjs";`);
    if (text) out.set(astroPath, text);
  }
  // "Publish at" on a built site: a scheduled GitHub Action rebuilds it when the time comes.
  if (components[PUBLISH_WORKFLOW] && !files.has(PUBLISH_WORKFLOW)) out.set(PUBLISH_WORKFLOW, components[PUBLISH_WORKFLOW]);
  out.delete(`src/components/gitupcms/${PUBLISH_WORKFLOW}`);

  for (const [path, text] of files) {
    if (!/^src\/.*\.astro$/.test(path) || !text.includes("</head>")) continue;
    const dir = relative(path, "src/components/gitupcms");
    let next = text.startsWith("---") ? text : `---\n---\n\n${text}`;
    const imports: string[] = [];
    if (!next.includes("gitupcms/PageSeo.astro")) {
      next = next.replace("</head>", "  <PageSeo />\n  </head>");
      imports.push(`import PageSeo from "${dir}/PageSeo.astro";`);
    }
    if (!next.includes("gitupcms/PageCode.astro")) {
      imports.push(`import PageCode from "${dir}/PageCode.astro";`);
      next = next.replace("</body>", "  <PageCode />\n  </body>");
    }
    // "Leave out of site search": Pagefind skips a body marked data-pagefind-ignore.
    // Several <body> tags in one file are alternatives ({a ? <body …> : <body …>}): each gets it.
    if (!next.includes("gitupcmsSearchExcluded") && /<body\b/.test(next) && !/<body\b[^>]*data-pagefind-ignore/.test(next)) {
      imports.push(`import { pageSettings as gitupcmsPageSettings } from "${dir}/page-settings";`);
      next = next
        .replace(/<body\b/g, "<body data-pagefind-ignore={gitupcmsSearchExcluded ? 'all' : undefined}")
        .replace(/^(---\r?\n[\s\S]*?)(\r?\n)---/, "$1$2const gitupcmsSearchExcluded = (await gitupcmsPageSettings(Astro.routePattern, Astro.currentLocale)).search?.exclude$2---");
    }
    if (imports.length) next = next.replace(/^---\r?\n/, (m) => `${m}${imports.join("\n")}\n`);
    if (next !== text) out.set(path, next);
  }
  return out;
};
