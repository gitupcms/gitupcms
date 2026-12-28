/**
 * After the AI rewrote a new site's service pages: deterministic steps that make the site's ids, URLs and menus
 * follow the business's services, so nothing the template shipped for its own demo business stays visible.
 * - renameServices: each service file is named after its new title (the default language's), each language's
 *   `urlSlug` after its own title, and every link to the old file names follows.
 * - syncNavigation: lists of service links (menus, site texts) are rebuilt from the services collection (with
 *   their sub-services where the template's list had them), links to pages that don't exist are dropped, and
 *   header panels (`mega.<type>` in site/<locale>.json) that hard-code links to the template's service pages
 *   are removed with their menu item.
 * Works on src/content/services/<locale>/*.md, src/content/menus/<locale>.json and src/content/site/<locale>.json.
 */
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** ASCII URL slug; "" when nothing Latin is left (Arabic, Chinese…), so the caller picks a fallback. */
export const slugify = (text: string) =>
  text.toLowerCase().replace(/ı/g, "i").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/-$/, "");
/** A sub-service's anchor on its service page (`#screen-repair`); the template computes the same id. */
export const subId = (name: string, index: number) => slugify(name) || `sub-${index + 1}`;

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;
const SUBS = /^subs:[^\n]*(?:\n[ \t]+-[^\n]*)*/m;

/** A YAML scalar as written in frontmatter: "double", 'single' or plain. */
const scalar = (raw: string) => {
  const v = raw.trim();
  if (v.startsWith('"')) {
    try {
      return String(JSON.parse(v));
    } catch {
      return v.slice(1, -1);
    }
  }
  if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
};

export const frontmatterValue = (md: string, key: string) => {
  const fm = FRONTMATTER.exec(md)?.[1] ?? "";
  const line = new RegExp(`^${key}:[ \\t]*(.*)$`, "m").exec(fm);
  return line ? scalar(line[1]) : undefined;
};

/** `subs:` as a block list or an inline JSON-style list. */
export const readSubs = (md: string): string[] => {
  const block = SUBS.exec(FRONTMATTER.exec(md)?.[1] ?? "")?.[0];
  if (!block) return [];
  const inline = block.match(/^subs:[ \t]*(\[.*\])\s*$/)?.[1];
  if (inline) {
    try {
      const list = JSON.parse(inline);
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && Boolean(x.trim())).map((x) => x.trim()) : [];
    } catch {
      return [];
    }
  }
  return [...block.matchAll(/^[ \t]+-[ \t]*(.*)$/gm)].map((m) => scalar(m[1])).filter(Boolean);
};

const setFrontmatter = (md: string, edit: (fm: string) => string) => md.replace(FRONTMATTER, (_, fm: string) => `---\n${edit(fm).replace(/^\n+|\n+$/g, "")}\n---`);

/** Replaces (or adds, or with [] removes) the `subs:` list. */
export const writeSubs = (md: string, subs: string[]) => {
  const block = subs.length ? `subs:\n${subs.map((s) => `  - ${JSON.stringify(s)}`).join("\n")}` : "";
  return setFrontmatter(md, (fm) => (SUBS.test(fm) ? fm.replace(SUBS, () => block).replace(/\n{2,}/g, "\n") : block ? `${fm}\n${block}` : fm));
};

/** Copies the one-line `keys` of `from`'s frontmatter into `md` as they are (number, string or path). */
export const copyValues = (md: string, from: string, keys: string[]) =>
  setFrontmatter(md, (fm) =>
    keys.reduce((out, key) => {
      const own = new RegExp(`^${key}:.*$`, "m");
      const line = own.exec(FRONTMATTER.exec(from)?.[1] ?? "")?.[0];
      return line && own.test(out) ? out.replace(own, () => line) : out;
    }, fm),
  );

/** Sets a string key; a new one goes right after `title:`. */
export const writeValue = (md: string, key: string, value: string) =>
  setFrontmatter(md, (fm) => {
    const line = `${key}: ${JSON.stringify(value)}`;
    const own = new RegExp(`^${key}:.*$`, "m");
    if (own.test(fm)) return fm.replace(own, () => line);
    return /^title:.*$/m.test(fm) ? fm.replace(/^title:.*$/m, (title) => `${title}\n${line}`) : `${fm}\n${line}`;
  });

const isDir = (path: string) => existsSync(path) && statSync(path).isDirectory();
const mdFiles = (dir: string) => (isDir(dir) ? readdirSync(dir).filter((f) => /\.mdx?$/.test(f)).sort() : []);
const stem = (file: string) => file.replace(/\.mdx?$/, "");

/**
 * Whether a template's service pages have sub-services: its services schema declares `subs`, or a sample
 * service file has them. The chat asks for sub-services only then (as it asks for location pages only when
 * the template has a locations collection).
 */
export const hasSubServices = (dir: string) => {
  const config = ["content.config.ts", "content.config.mts", "content.config.js", "content.config.mjs", "content/config.ts"].map((f) => join(dir, "src", f)).find(existsSync);
  if (config) {
    const source = readFileSync(config, "utf8");
    const start = source.search(/\bservices\s*=\s*defineCollection\(/);
    if (start >= 0) {
      // Its schema: up to the next collection.
      const open = source.indexOf("(", start) + 1;
      const next = source.slice(open).search(/defineCollection\(/);
      if (/\bsubs\s*:/.test(source.slice(open, next >= 0 ? open + next : undefined))) return true;
    }
  }
  const services = join(dir, "src", "content", "services");
  if (!isDir(services)) return false;
  const files = [...mdFiles(services).map((f) => join(services, f)), ...readdirSync(services).filter((d) => isDir(join(services, d))).flatMap((d) => mdFiles(join(services, d)).map((f) => join(services, d, f)))];
  return files.some((f) => SUBS.test(FRONTMATTER.exec(readFileSync(f, "utf8"))?.[1] ?? ""));
};

/** Text files under src/content whose links may name a service page. */
const contentFiles = (dir: string): string[] =>
  isDir(dir) ? readdirSync(dir).flatMap((name) => (isDir(join(dir, name)) ? contentFiles(join(dir, name)) : /\.(md|mdx|json|ya?ml)$/.test(name) ? [join(dir, name)] : [])) : [];

/** `/services/old/…` → `/services/new/…` in a text, every id in one pass (so a → b, b → c never chains). */
export const renameLinks = (text: string, ids: Record<string, string>, section = "services") => {
  const old = Object.keys(ids).filter((id) => ids[id] !== id).sort((a, b) => b.length - a.length);
  if (!old.length) return text;
  const pattern = new RegExp(`/${section}/(${old.map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?=[/#?"'\\s)\\]]|$)`, "g");
  return text.replace(pattern, (_, id: string) => `/${section}/${ids[id]}`);
};

/**
 * Names every service file after its title in `defaultLocale` (the same file name in every language), sets each
 * language's `urlSlug` to its own title's slug (unique in that language), and points every link in
 * src/content at the new names. Returns old file name → new one.
 */
export const renameServices = (dir: string, defaultLocale: string) => renameEntries(dir, defaultLocale, "services", "services");
/** The same for the blog posts; `urlSlug`s only where the template's posts use them (elsewhere the file name is the address). */
export const renamePosts = (dir: string, defaultLocale: string) => renameEntries(dir, defaultLocale, "posts", "blog");

/** A title's address: whole words only, where slugify alone cuts in the middle of one. */
const titleSlug = (title: string) => {
  const words = title.split(/\s+/);
  while (words.length > 1 && slugify(words.join(" ")).length > 58) words.pop();
  return slugify(words.join(" "));
};

const renameEntries = (dir: string, defaultLocale: string, collection: "services" | "posts", section: string): Record<string, string> => {
  const content = join(dir, "src", "content");
  const root = join(content, collection);
  const locales = isDir(root) ? readdirSync(root).filter((d) => isDir(join(root, d))).sort() : [];
  if (!locales.length) return {};
  const base = locales.includes(defaultLocale) ? defaultLocale : locales[0];
  const files = new Map(locales.map((l) => [l, new Map(mdFiles(join(root, l)).map((f) => [f, readFileSync(join(root, l, f), "utf8")]))]));
  const ownSlugs = collection === "services" || [...files.values()].some((m) => [...m.values()].some((md) => frontmatterValue(md, "urlSlug") !== undefined));
  const ids: Record<string, string> = {};
  const taken = new Set<string>();
  const unique = (want: string, used: Set<string>) => {
    let id = want;
    for (let n = 2; used.has(id); n++) id = `${want}-${n}`;
    used.add(id);
    return id;
  };
  const all = [...new Set(locales.flatMap((l) => [...files.get(l)!.keys()].map(stem)))].sort();
  for (const old of all) {
    const md = files.get(base)!.get(`${old}.md`) ?? files.get(base)!.get(`${old}.mdx`) ?? locales.map((l) => files.get(l)!.get(`${old}.md`)).find(Boolean) ?? "";
    ids[old] = unique(titleSlug(frontmatterValue(md, "title") ?? "") || old, taken);
  }
  for (const l of locales) {
    const used = new Set<string>();
    const dirPath = join(root, l);
    const next = [...files.get(l)!].map(([file, md]) => {
      const id = ids[stem(file)];
      const url = unique(titleSlug(frontmatterValue(md, "title") ?? "") || id, used);
      return [`${id}${file.slice(stem(file).length)}`, ownSlugs ? writeValue(md, "urlSlug", url) : md] as const;
    });
    // Old names first, then new ones: a new name may be another file's old one.
    for (const file of files.get(l)!.keys()) unlinkSync(join(dirPath, file));
    for (const [file, md] of next) writeFileSync(join(dirPath, file), md);
  }
  for (const file of contentFiles(content)) {
    const text = readFileSync(file, "utf8");
    const out = renameLinks(text, ids, section);
    if (out !== text) writeFileSync(file, out);
  }
  return ids;
};

type Link = { label: string; href: string; children?: Link[]; [key: string]: unknown };
type Service = { id: string; title: string; order: number; subs: string[] };

/** A locale's services, in their `order`. */
export const servicesOf = (dir: string, locale: string): Service[] => {
  const folder = join(dir, "src", "content", "services", locale);
  return mdFiles(folder)
    .map((f) => {
      const md = readFileSync(join(folder, f), "utf8");
      return { id: stem(f), title: frontmatterValue(md, "title") || stem(f), order: Number(frontmatterValue(md, "order")) || 0, subs: readSubs(md) };
    })
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
};

/** URL sections whose entries live in a differently named collection (as in the templates' languages.ts). */
const SECTION_COLLECTIONS: Record<string, string> = { blog: "posts", compare: "comparisons", for: "audiences" };
const ENTRY = /^\/services\/[^/#?]+/;
const isLink = (v: unknown): v is Link => Boolean(v) && typeof v === "object" && typeof (v as Link).href === "string" && typeof (v as Link).label === "string";
/** A list of links to the services section, at least one of them a service page: the site's service menu. */
const isServiceList = (list: Link[]) => list.length > 0 && list.every((l) => l.href.startsWith("/services/")) && list.some((l) => ENTRY.test(l.href));
const hasEntryLink = (v: unknown): boolean => (typeof v === "string" ? ENTRY.test(v) : v && typeof v === "object" ? Object.values(v).some(hasEntryLink) : false);

/**
 * Rebuilds a locale's navigation from its services (see the file comment). `menus`: menus/<locale>.json
 * (`{ header: [...], footer: [...] }`); `site`: site/<locale>.json. Both are changed in place; returns the
 * `mega` panel keys it dropped.
 */
export const syncLocale = (menus: Record<string, Link[]> | null, site: Record<string, any> | null, services: Service[], exists: (href: string) => boolean) => {
  const rebuilt = (list: Link[], withSubs: boolean): Link[] => [
    ...services.map((s) => ({
      label: s.title,
      href: `/services/${s.id}/`,
      ...(withSubs && s.subs.length ? { children: s.subs.map((name, i) => ({ label: name, href: `/services/${s.id}/#${subId(name, i)}` })) } : {}),
    })),
    // The section's own page ("All services") stays, after them.
    ...list.filter((l) => !ENTRY.test(l.href)),
  ];
  const dropped = new Set<string>();
  if (site?.mega && typeof site.mega === "object")
    for (const [key, panel] of Object.entries(site.mega))
      if (hasEntryLink(panel)) {
        delete site.mega[key];
        dropped.add(key);
      }
  const syncList = (list: Link[]): Link[] => {
    if (isServiceList(list)) return rebuilt(list, list.some((l) => l.children?.length));
    return list.flatMap((item) => {
      if (typeof item.type === "string" && dropped.has(item.type)) return [];
      const children = Array.isArray(item.children) ? syncList(item.children) : undefined;
      if (!exists(item.href) && !children?.length) return [];
      const out: Link = { ...item, ...(exists(item.href) ? {} : { href: children![0].href }) };
      if (children?.length) out.children = children;
      else delete out.children;
      return [out];
    });
  };
  if (menus) for (const key of Object.keys(menus)) if (Array.isArray(menus[key])) menus[key] = syncList(menus[key]);
  // Link lists in the site texts (footer columns…): the same rules.
  const walk = (v: any): any => {
    if (Array.isArray(v)) return v.length && v.every(isLink) ? syncList(v) : v.map(walk);
    if (v && typeof v === "object") for (const k of Object.keys(v)) v[k] = walk(v[k]);
    return v;
  };
  if (site) walk(site);
  return [...dropped];
};

/** Whether a root-relative link in `locale` goes to a page the site builds: entries by file, a section index when it has entries. */
export const pageExists = (dir: string, locale: string, href: string) => {
  if (!href.startsWith("/") || href.startsWith("//")) return true;
  const [section, entry] = href.replace(/[#?].*$/, "").split("/").filter(Boolean);
  if (!section) return true;
  const content = join(dir, "src", "content");
  // A collection the config declares but whose folder is gone (Geo-Pages off, no posts) has no pages.
  const config = join(dir, "src", "content.config.ts");
  const declared = existsSync(config) ? [...readFileSync(config, "utf8").matchAll(/base:\s*["'`]\.\/src\/content\/([\w-]+)/g)].map((m) => m[1]) : [];
  const collection = [section, SECTION_COLLECTIONS[section]].find((c) => c && (isDir(join(content, c)) || declared.includes(c)));
  if (!collection) return true;
  const folder = join(content, collection, locale);
  if (!entry) return mdFiles(folder).length > 0;
  return mdFiles(folder).some((f) => stem(f) === entry);
};

const readJson = (file: string) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null);

/** syncLocale for every locale with services, menus or site texts in the site in `dir`. */
export const syncNavigation = (dir: string, locales: string[]) => {
  const content = join(dir, "src", "content");
  for (const locale of locales) {
    const menusFile = join(content, "menus", `${locale}.json`);
    const siteFile = join(content, "site", `${locale}.json`);
    const menus = readJson(menusFile);
    const site = readJson(siteFile);
    if (!menus && !site) continue;
    syncLocale(menus, site, servicesOf(dir, locale), (href) => pageExists(dir, locale, href));
    if (menus) writeFileSync(menusFile, `${JSON.stringify(menus, null, 2)}\n`);
    if (site) writeFileSync(siteFile, `${JSON.stringify(site, null, 2)}\n`);
  }
};
