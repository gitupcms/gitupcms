/**
 * The language kit: a language switcher and hreflang tags for any Astro site, built only on
 * Astro's own i18n config (`astro:config/client`), so they follow Configure site → Languages.
 * Used when creating a site from a template and from Configure site for any imported repo.
 *
 * - Copies `kit/i18n/*` to `src/components/i18n/` (a copy the site already has is kept).
 * - Layouts (files with `</head>`): adds `<Hreflang />` unless the site already writes hreflang,
 *   and makes `<html lang="xx">` follow `Astro.currentLocale`.
 * - `{/* gitupcms:language-switcher *\/}placeholder{/* /gitupcms:language-switcher *\/}` in a component
 *   becomes `<LanguageSwitcher />` with the placeholder's classes (templates mark where it goes).
 *   Other sites place `<LanguageSwitcher />` themselves.
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";

export const KIT_DIR = "src/components/i18n";
const SOURCE = join(process.cwd(), "kit", "i18n");
const MARKER = /\{\/\*\s*gitupcms:language-switcher\s*\*\/\}(?:([\s\S]*?)\{\/\*\s*\/gitupcms:language-switcher\s*\*\/\})?/;

export const kitFiles = () => new Map(readdirSync(SOURCE).map((f) => [`${KIT_DIR}/${f}`, readFileSync(join(SOURCE, f), "utf8")]));

/** Adds `import Name from "<relative kit path>"` to an .astro file's frontmatter. */
const addImport = (src: string, file: string, name: string) => {
  if (new RegExp(`import\\s+${name}\\b`).test(src)) return src;
  let rel = posix.relative(dirname(file), `${KIT_DIR}/${name}.astro`);
  if (!rel.startsWith(".")) rel = `./${rel}`;
  const line = `import ${name} from "${rel}";\n`;
  const fm = src.match(/^\s*---\r?\n/);
  return fm ? src.slice(0, fm[0].length) + line + src.slice(fm[0].length) : `---\n${line}---\n\n${src}`;
};

/** Changes (path → new text) that install the kit into the site's .astro files. */
export const applyI18nKit = (files: Map<string, string>) => {
  const changes = new Map<string, string>();
  for (const [path, text] of kitFiles()) if (!files.has(path)) changes.set(path, text);
  const result = { changes, layouts: 0, switcher: 0, ownHreflang: false };
  for (const [path, src] of files) {
    if (!path.endsWith(".astro") || path.startsWith(`${KIT_DIR}/`)) continue;
    let out = src;
    if (/<\/head>/i.test(out)) {
      result.layouts++;
      // A site with its own hreflang keeps it: two sets would contradict each other.
      if (/hreflang/i.test(out)) result.ownHreflang = true;
      else out = addImport(out.replace(/([ \t]*)<\/head>/i, (_, indent: string) => `${indent}  <Hreflang />\n${indent}</head>`), path, "Hreflang");
      out = out.replace(/<html([^>]*?)\slang=(["'])([\w-]+)\2/i, (_, attrs: string, _q: string, lang: string) => `<html${attrs} lang={Astro.currentLocale ?? "${lang}"}`);
    }
    if (MARKER.test(out)) {
      result.switcher++;
      // The placeholder between the markers lends its classes, so the switcher fits where it was.
      out = addImport(
        out.replace(MARKER, (_, placeholder?: string) => {
          const cls = placeholder?.match(/\sclass=(["'])([^"']*)\1/)?.[2];
          return cls ? `<LanguageSwitcher class="${cls}" />` : "<LanguageSwitcher />";
        }),
        path,
        "LanguageSwitcher",
      );
    }
    if (out !== src) changes.set(path, out);
  }
  return result;
};

/** The kit reads `astro:config/client`, which Astro has since 5.7. */
export const supportsKit = (packageJson: string | null) => {
  const range = (() => {
    try {
      const pkg = JSON.parse(packageJson ?? "");
      return String(pkg.dependencies?.astro ?? pkg.devDependencies?.astro ?? "");
    } catch {
      return "";
    }
  })();
  const m = range.match(/(\d+)\.(\d+)/);
  return !m || Number(m[1]) > 5 || (Number(m[1]) === 5 && Number(m[2]) >= 7);
};

// Codes hreflang rejects that people often type (ISO 639-1 language, ISO 3166-1 region).
const MISTAKES: Record<string, string> = { jp: "ja", cn: "zh-cn", eng: "en", ger: "de", gr: "el", dk: "da", cz: "cs", ua: "uk", "en-uk": "en-gb" };

/** A locale for new sites: a language code (`de`, `pt-br`, `zh-hant`) that also works as hreflang. */
export const checkLocale = (code: string) => {
  const c = code.trim().toLowerCase().replace(/_/g, "-");
  if (MISTAKES[c]) return { error: `"${code}" is not a language code. Use "${MISTAKES[c]}".` };
  if (!/^[a-z]{2}(-([a-z]{4}|[a-z]{2}|\d{3}))?$/.test(c)) return { error: `"${code}" is not a language code like "en", "pt-br" or "zh-hant".` };
  return { code: c };
};

export const knownLanguage = (code: string) => {
  try {
    return checkLocale(code).code === code && new Intl.DisplayNames(["en"], { type: "language", fallback: "none" }).of(code) !== undefined;
  } catch {
    return false;
  }
};

/**
 * Languages of a site without an i18n config, from Astro's locale folders (`src/pages/de/…`,
 * `src/content/blog/de/…`).
 */
export const detectLocales = (paths: string[]) => {
  const found = new Set<string>();
  let rootPages = false;
  for (const path of paths) {
    const page = path.match(/^src\/pages\/(.+)$/)?.[1];
    const parts = (page ?? path.match(/^src\/content\/[^/]+\/(.+)$/)?.[1])?.split("/");
    if (!parts) continue;
    if (parts.length > 1 && knownLanguage(parts[0])) found.add(parts[0]);
    // index/404 often only redirect or catch errors; other pages outside locale folders belong to the default locale.
    else if (page && !/^(index|404|500)\.\w+$/.test(page) && !/^(api|_)/.test(page) && /\.(astro|md|mdx|html)$/.test(page)) rootPages = true;
  }
  if (!found.size) return null;
  const locales = [...found].sort();
  // shortcut: a default locale without a folder (pages at the root) is guessed as "en"; Configure shows it to check.
  const defaultLocale = found.has("en") || rootPages ? "en" : locales[0];
  // As in Astro's docs: the default locale in its own folder means prefixDefaultLocale.
  return { locales: found.has(defaultLocale) ? locales : [defaultLocale, ...locales], defaultLocale, prefixDefaultLocale: found.has(defaultLocale) };
};

/** Locale slots of a path: each folder or file name that is a language code, with the path around it. */
const localeSlots = (path: string) => {
  const parts = path.split("/");
  return parts.flatMap((part, i) => {
    const last = i === parts.length - 1;
    const stem = last ? part.replace(/\.[^.]+$/, "") : part;
    if (!/^[a-z]{2}(-[a-z0-9]+)?$/.test(stem) || !knownLanguage(stem)) return [];
    return [{ locale: stem, key: [...parts.slice(0, i), `*${part.slice(stem.length)}`, ...parts.slice(i + 1)].join("/") }];
  });
};

/** The same file in other languages (`site/en.json` → `site/tr.json`, `blog/en/a.md` → `blog/de/a.md`). */
export const localeSiblings = (paths: string[], path: string) => {
  for (const { locale, key } of localeSlots(path)) {
    const siblings = paths.flatMap((p) => localeSlots(p).filter((s) => s.key === key && s.locale !== locale).map((s) => ({ path: p, locale: s.locale })));
    if (siblings.length) return { locale, siblings };
  }
  return null;
};

/** Whether any file exists in more than one language. */
export const hasLocaleSiblings = (paths: string[]) => {
  const seen = new Map<string, string>();
  for (const p of paths)
    for (const s of localeSlots(p)) {
      if ((seen.get(s.key) ?? s.locale) !== s.locale) return true;
      seen.set(s.key, s.locale);
    }
  return false;
};
