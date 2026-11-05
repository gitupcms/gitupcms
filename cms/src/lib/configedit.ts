/**
 * Edits the site's own Astro files instead of keeping a CMS config:
 * collections in `src/content.config.ts`, `site` and `i18n` in astro.config.
 * Edits are surgical: only the changed collection or property is rewritten,
 * so the rest of the file (comments, custom code, formatting) stays as it was.
 */

import { balanced, entryId, splitTopLevel, type Field } from "./detect.ts";

/** A field as the config editor sends it; `expr` is the original zod source, kept while the field is unchanged. */
export type FieldSpec = Field & { expr?: string; fields?: FieldSpec[]; of?: FieldSpec };

export type CollectionSpec =
  | { name: string; kind: "glob"; base: string; pattern: string; fields: FieldSpec[] | null }
  /**
   * file(): many entries in one data file. `single`: the whole file (or `part` of it) is one entry with that id.
   * `reader`: the site's own parse call for `part` (e.g. `yaml.load`), else JSON.parse.
   */
  | { name: string; kind: "file"; file: string; part?: string; single?: string; reader?: string; fields: FieldSpec[] | null };

type Entry = { key: string; start: number; valueStart: number; end: number };

/** `key: value` entries of the object literal opening at `open`, with absolute positions (comments skipped). */
export const objectRanges = (src: string, open: number): Entry[] => {
  const entries: Entry[] = [];
  let depth = 0;
  let start = -1;
  const push = (end: number) => {
    const text = src.slice(start, end);
    const lead = text.length - text.trimStart().length;
    const m = text.trim().match(/^(?:\.\.\.|["']([^"']+)["']|([A-Za-z_$][\w$]*))\s*(:)?/);
    if (m && text.trim()) {
      const key = m[1] ?? m[2] ?? "...";
      entries.push({ key, start: start + lead, valueStart: m[3] ? start + lead + m[0].length : start + lead, end: start + text.trimEnd().length });
    }
  };
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === "\\") i++;
    } else if (c === "/" && src[i + 1] === "/") {
      if (depth === 1 && start !== -1 && !src.slice(start, i).trim()) start = src.indexOf("\n", i);
      i = src.indexOf("\n", i);
      if (i === -1) break;
    } else if (c === "/" && src[i + 1] === "*") {
      const close = src.indexOf("*/", i) + 1;
      if (depth === 1 && start !== -1 && !src.slice(start, i).trim()) start = close + 1;
      i = close;
    } else if ("([{".includes(c)) {
      if (++depth === 1) start = i + 1;
    } else if (")]}".includes(c)) {
      if (--depth === 0) {
        push(i);
        return entries;
      }
    } else if (c === "," && depth === 1) {
      push(i);
      start = i + 1;
    }
  }
  return entries;
};

const indentAt = (src: string, pos: number) => src.slice(src.lastIndexOf("\n", pos - 1) + 1, pos).match(/^\s*/)![0];

/**
 * Sets (value: source text), adds, or removes (value: undefined) one property of
 * the object literal opening at `open`. Returns the new source.
 */
export const setProperty = (src: string, open: number, key: string, value: string | undefined) => {
  const entries = objectRanges(src, open);
  const hit = entries.find((e) => e.key === key);
  const close = open + (balanced(src, open)?.length ?? 0) + 1;
  if (hit && value !== undefined) return src.slice(0, hit.valueStart) + (hit.valueStart === hit.start ? `${key}: ` : " ") + value + src.slice(hit.end);
  if (hit) {
    // Drop the entry with its comma; a line that only held it goes too.
    const after = src.slice(hit.end).match(/^\s*,/)?.[0] ?? "";
    let from = hit.start;
    let to = hit.end + after.length;
    const lineStart = src.lastIndexOf("\n", from - 1) + 1;
    const lineEnd = src.indexOf("\n", to);
    if (!src.slice(lineStart, from).trim() && lineEnd >= 0 && !src.slice(to, lineEnd).trim()) [from, to] = [lineStart, lineEnd + 1];
    else if (after) to += src.slice(to).match(/^[ \t]*/)![0].length;
    else {
      // Last entry on a shared line: take the comma before it instead.
      const before = src.slice(0, from).match(/,[ \t]*$/);
      if (before) from -= before[0].length;
    }
    return src.slice(0, from) + src.slice(to);
  }
  if (value === undefined) return src;
  const prop = /^[A-Za-z_$][\w$]*$/.test(key) ? key : quote(src, key);
  const last = entries.at(-1);
  if (!last) {
    const multiline = src.slice(open, close).includes("\n") || value.includes("\n");
    const pad = indentAt(src, open);
    return multiline ? `${src.slice(0, open + 1)}\n${pad}  ${prop}: ${value},\n${pad}${src.slice(close)}` : `${src.slice(0, open + 1)} ${prop}: ${value} ${src.slice(close)}`;
  }
  const comma = src.slice(last.end).match(/^\s*,/)?.[0];
  const between = src.slice(last.end + (comma?.length ?? 0), close);
  if (src.slice(open, close).includes("\n")) {
    const pad = indentAt(src, last.start);
    const at = last.end + (comma?.length ?? 0);
    return `${src.slice(0, last.end)}${comma ?? ","}\n${pad}${prop}: ${value},${src.slice(at).replace(/^,/, "")}`;
  }
  return `${src.slice(0, last.end)}, ${prop}: ${value}${between.trim() ? between : comma ? "" : " "}${src.slice(close)}`.replace(/,\s*,/, ",");
};

/** Quotes like the file does: single quotes if it mostly uses them. */
export const quote = (src: string, text: string) => {
  const single = (src.match(/'/g)?.length ?? 0) > (src.match(/"/g)?.length ?? 0);
  // JSON escapes newlines and backslashes; only the quote char differs.
  return single ? `'${JSON.stringify(text).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'` : JSON.stringify(text);
};

/** Zod source for a field; unchanged fields keep their original source. */
export const zodOf = (f: FieldSpec, q: (s: string) => string): string => {
  if (f.expr) return f.expr;
  const inner = (): string => {
    switch (f.type) {
      case "number":
        return "z.number()";
      case "boolean":
        return "z.boolean()";
      case "date":
        return "z.coerce.date()";
      case "image":
        return "image()";
      case "select":
        return `z.enum([${(f.options ?? []).map(q).join(", ")}])`;
      case "reference":
        return `reference(${q(f.collection ?? "")})`;
      case "list":
        return `z.array(${zodOf({ ...(f.of ?? { name: f.name, type: "string" }), required: true, default: undefined, expr: f.of?.expr }, q)})`;
      case "object":
        return `z.object({ ${(f.fields ?? []).map((c) => `${key(c.name, q)}: ${zodOf(c, q)}`).join(", ")} })`;
      default:
        return "z.string()";
    }
  };
  const fallback = f.default !== undefined ? `.default(${JSON.stringify(f.default)})` : f.required === false ? ".optional()" : "";
  return inner() + fallback;
};

const key = (name: string, q: (s: string) => string) => (/^[A-Za-z_$][\w$]*$/.test(name) ? name : q(name));

const usesImage = (fields: FieldSpec[]): boolean => fields.some((f) => (!f.expr && f.type === "image") || /\bimage\s*\(/.test(f.expr ?? "") || usesImage([...(f.fields ?? []), ...(f.of ? [f.of] : [])]));
const usesReference = (src: string) => /\breference\s*\(/.test(src);

/** The `defineCollection({...})` source for a collection; `schema` is the original schema source when fields are unchanged. */
export const collectionSource = (spec: CollectionSpec, src: string, schema?: string) => {
  const q = (s: string) => quote(src, s);
  let loader: string;
  const slash = spec.kind === "file" ? spec.file.lastIndexOf("/") : -1;
  if (spec.kind === "glob") loader = `glob({ base: ${q(`./${spec.base.replace(/^\.?\//, "")}`)}, pattern: ${q(spec.pattern)} })`;
  // One whole file as one entry: glob() of that file reads JSON, YAML and TOML without a parser (id: the file name).
  else if (spec.single && !spec.part && slash > 0 && entryId(spec.file.slice(slash + 1)) === spec.single)
    loader = `glob({ base: ${q(`./${spec.file.slice(0, slash)}`)}, pattern: ${q(spec.file.slice(slash + 1))} })`;
  else {
    const read = `${spec.reader ?? "JSON.parse"}(text)${spec.part ? (/^[A-Za-z_$][\w$]*$/.test(spec.part) ? `.${spec.part}` : `[${q(spec.part)}]`) : ""}`;
    // file() wants a list of entries; one settings object becomes a single entry with an id.
    const parser = spec.single ? `(text) => ({ ${key(spec.single, q)}: ${read} })` : spec.part ? `(text) => ${read}` : null;
    loader = parser ? `file(${q(spec.file)}, { parser: ${parser} })` : `file(${q(spec.file)})`;
  }
  let schemaSrc = schema;
  // No fields means no schema: Astro then keeps every key. An empty z.object() would drop them all.
  if (spec.fields && !spec.fields.some((f) => f.type !== "markdown")) schemaSrc = undefined;
  else if (spec.fields) {
    const fields = spec.fields.filter((f) => f.type !== "markdown");
    const body = fields.map((f) => `    ${key(f.name, q)}: ${zodOf(f, q)},`).join("\n");
    const object = fields.length ? `z.object({\n${body}\n  })` : "z.object({})";
    schemaSrc = usesImage(fields) ? `({ image }) =>\n    ${object.replace(/\n/g, "\n  ")}` : object;
  }
  return `defineCollection({\n  loader: ${loader},${schemaSrc ? `\n  schema: ${schemaSrc},` : ""}\n})`;
};

const IDENT = /^[A-Za-z_$][\w$]*$/;
const camel = (name: string) => name.replace(/[^A-Za-z0-9_$]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : "")).replace(/^(\d)/, "_$1") || "collection";

/** Makes sure `import { names } from "module"` covers the names. */
export const ensureImport = (src: string, module: string, names: string[]) => {
  const re = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*["']${module.replace(/[/.]/g, "\\$&")}["'];?`);
  const m = src.match(re);
  if (m) {
    const have = m[1].split(",").map((s) => s.trim()).filter(Boolean);
    const missing = names.filter((n) => !have.some((h) => h === n || h.endsWith(` as ${n}`)));
    if (!missing.length) return src;
    return src.replace(m[0], m[0].replace(`{${m[1]}}`, `{ ${[...have, ...missing].join(", ")} }`));
  }
  const missing = names.filter((n) => !new RegExp(`import[^;]*\\b${n}\\b[^;]*from`).test(src));
  if (!missing.length) return src;
  const line = `import { ${missing.join(", ")} } from ${quote(src, module)}${/;\s*$/m.test(src.split("\n").find((l) => l.startsWith("import")) ?? ";") ? ";" : ""}\n`;
  const imports = [...src.matchAll(/^import[^\n]*\n/gm)];
  const at = imports.length ? imports.at(-1)!.index! + imports.at(-1)![0].length : 0;
  return src.slice(0, at) + line + src.slice(at);
};

/**
 * Lets git track Astro's generated JSON Schemas (.astro/collections/) so WuppyCMS reads code-built
 * schemas exactly. Git can't re-include a file inside an ignored folder, so `.astro/` becomes `.astro/*`.
 * shortcut: only a root `.astro` / `.astro/` line is rewritten; `**\/.astro` style rules are left alone.
 */
export const trackAstroSchemas = (src: string) => {
  let prefix: string | null = null;
  const lines = src.split("\n").map((l) => {
    const m = l.match(/^(\/?)\.astro(\/\*?)?\s*$/);
    if (!m) return l;
    prefix = m[1];
    return `${m[1]}.astro/*`;
  });
  if (prefix === null || /^!\/?\.astro\/collections\/?\s*$/m.test(src)) return lines.join("\n");
  return `${lines.join("\n").trimEnd()}\n!${prefix}.astro/collections/\n`;
};

const EMPTY_CONFIG = `import { defineCollection } from 'astro:content'\n\nexport const collections = {}\n`;

/** Start of the `defineCollection(` call a collections entry points to (inline or through a variable). */
const definitionOf = (src: string, value: string, entry: Entry) => {
  if (value.startsWith("defineCollection")) return entry.valueStart + src.slice(entry.valueStart).search(/\S/);
  const m = new RegExp(`(?:const|let|var)\\s+${value}\\s*=\\s*(?=defineCollection\\s*\\()`).exec(src);
  return m ? m.index + m[0].length : -1;
};

/**
 * Applies collection changes to content.config source (or creates the file).
 * `upsert`: collections to add or replace; `remove`: names to drop. Untouched collections stay byte for byte.
 */
export const editContentConfig = (source: string | null, upsert: CollectionSpec[], remove: string[]) => {
  let src = source?.trim() ? source : EMPTY_CONFIG;
  const exportOpen = () => {
    const m = src.match(/export\s+const\s+collections\s*=\s*\{/);
    if (!m) throw new Error("The content config has no `export const collections = { ... }`.");
    return m.index! + m[0].length - 1;
  };
  if (!/export\s+const\s+collections\s*=/.test(src)) src = `${src.trimEnd()}\n\nexport const collections = {}\n`;

  for (const name of remove) {
    const open = exportOpen();
    const entry = objectRanges(src, open).find((e) => e.key === name);
    if (!entry) continue;
    const value = src.slice(entry.valueStart, entry.end).trim() || name;
    src = setProperty(src, open, name, undefined);
    // Drop the variable too when nothing else uses it.
    if (IDENT.test(value) && (src.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, "").match(new RegExp(`\\b${value}\\b`, "g"))?.length ?? 0) === 1) {
      const m = new RegExp(`(?:export\\s+)?(?:const|let|var)\\s+${value}\\s*=\\s*defineCollection\\s*\\(`).exec(src);
      if (m) {
        const open2 = m.index + m[0].length - 1;
        let end = open2 + (balanced(src, open2)?.length ?? 0) + 2;
        end += src.slice(end).match(/^;?[ \t]*\n?\s*?\n?/)?.[0].length ?? 0;
        src = src.slice(0, m.index) + src.slice(end);
      }
    }
  }

  for (const spec of upsert) {
    const open = exportOpen();
    const entry = objectRanges(src, open).find((e) => e.key === spec.name);
    if (entry) {
      const value = src.slice(entry.valueStart, entry.end).trim() || spec.name;
      const start = definitionOf(src, value, entry);
      if (start < 0) throw new Error(`Collection "${spec.name}" is not a defineCollection() WuppyCMS can edit.`);
      const callOpen = src.indexOf("(", start);
      const options = balanced(src, callOpen) ?? "";
      const optionsOpen = options.trim().startsWith("{") ? callOpen + 1 + options.indexOf("{") : -1;
      const schema = optionsOpen >= 0 ? objectRanges(src, optionsOpen).find((e) => e.key === "schema") : undefined;
      const replacement = collectionSource(spec, src, schema && src.slice(schema.valueStart, schema.end).trim());
      src = src.slice(0, start) + replacement + src.slice(callOpen + options.length + 2);
    } else {
      const variable = camel(spec.name);
      const taken = new RegExp(`\\b${variable}\\b`).test(src);
      const id = taken ? `${variable}Collection` : variable;
      const exportStart = src.search(/export\s+const\s+collections\s*=/);
      src = `${src.slice(0, exportStart)}const ${id} = ${collectionSource(spec, src)}\n\n${src.slice(exportStart)}`;
      src = setProperty(src, exportOpen(), spec.name, id);
      // `blog: blog` -> `blog`
      if (id === spec.name) src = src.replace(new RegExp(`\\b${id}: ${id}\\b`), id);
    }
  }

  src = ensureImport(src, "astro:content", usesReference(src) ? ["defineCollection", "reference"] : ["defineCollection"]);
  const loaders = [/\bglob\s*\(/.test(src) && "glob", /\bfile\s*\(/.test(src) && "file"].filter(Boolean) as string[];
  if (loaders.length) src = ensureImport(src, "astro/loaders", loaders);
  if (/\bz\./.test(src)) src = ensureImport(src, "astro/zod", ["z"]);
  return src;
};

/** The object literal holding the Astro config: `defineConfig({...})` or `export default {...}`. */
export const astroConfigObject = (src: string) => {
  const m = src.match(/defineConfig\s*\(\s*\{/) ?? src.match(/export\s+default\s*\{/);
  if (!m) return -1;
  return m.index! + m[0].length - 1;
};

/** `fallbackToDefault`: every other locale falls back to the default one, so each locale URL exists before it's translated. */
export type AstroSettings = { site?: string | null; i18n?: { locales: string[]; defaultLocale: string; prefixDefaultLocale: boolean } | null; fallbackToDefault?: boolean };

/** Items of an i18n `locales` array: `"en"` or a custom path `{ path: "french", codes: [...] }`, keyed by the path (the folder name). */
const localeItems = (array: string) =>
  splitTopLevel(balanced(array.trim(), 0) ?? "").flatMap((item) => {
    const path = item.startsWith("{") ? item.match(/\bpath\s*:\s*["'`]([^"'`]+)["'`]/)?.[1] : item.match(/^["'`]([^"'`]+)["'`]$/)?.[1];
    return path ? [{ path, source: item }] : [];
  });

/** Sets `site` and `i18n` in astro.config (null removes them). Other i18n options (fallback, domains) are kept. */
export const editAstroConfig = (src: string, settings: AstroSettings) => {
  const open = astroConfigObject(src);
  if (open < 0) throw new Error("Could not find defineConfig({ ... }) in astro.config.");
  const q = (s: string) => quote(src, s);
  let out = src;
  if (settings.site !== undefined) out = setProperty(out, open, "site", settings.site ? q(settings.site) : undefined);
  if (settings.i18n !== undefined) {
    const entry = objectRanges(out, open).find((e) => e.key === "i18n");
    if (!settings.i18n) out = setProperty(out, open, "i18n", undefined);
    else {
      const { locales, defaultLocale, prefixDefaultLocale } = settings.i18n;
      if (!entry || out[entry.valueStart + (out.slice(entry.valueStart).length - out.slice(entry.valueStart).trimStart().length)] !== "{") {
        const others = locales.filter((l) => l !== defaultLocale);
        const fallback = settings.fallbackToDefault && others.length ? `, fallback: { ${others.map((l) => `${key(l, q)}: ${q(defaultLocale)}`).join(", ")} }` : "";
        out = setProperty(out, open, "i18n", `{ locales: [${locales.map(q).join(", ")}], defaultLocale: ${q(defaultLocale)}${fallback}, routing: { prefixDefaultLocale: ${prefixDefaultLocale} } }`);
      } else {
        const i18nOpen = out.indexOf("{", entry.valueStart);
        // Custom paths ({ path, codes }) stay as written; locales come and go by their path.
        const current = objectRanges(out, i18nOpen).find((e) => e.key === "locales");
        const items = current ? localeItems(out.slice(current.valueStart, current.end)) : [];
        out = setProperty(out, i18nOpen, "locales", `[${locales.map((l) => items.find((i) => i.path === l)?.source ?? q(l)).join(", ")}]`);
        out = setProperty(out, i18nOpen, "defaultLocale", q(defaultLocale));
        const routing = objectRanges(out, i18nOpen).find((e) => e.key === "routing");
        const routingText = routing ? out.slice(routing.valueStart, routing.end).trim() : "";
        // `routing: "manual"` turns Astro's i18n middleware off and allows no other routing option: leave it.
        if (routingText.startsWith("{")) out = setProperty(out, out.indexOf("{", routing!.valueStart), "prefixDefaultLocale", String(prefixDefaultLocale));
        else if (!routing) out = setProperty(out, i18nOpen, "routing", `{ prefixDefaultLocale: ${prefixDefaultLocale} }`);
        // Astro's config check fails on fallback/domains keys (or fallback targets) that aren't locales,
        // and on the default locale as a fallback key: drop those entries when locales change.
        for (const key of ["fallback", "domains"]) {
          const record = objectRanges(out, i18nOpen).find((e) => e.key === key);
          if (!record || !out.slice(record.valueStart, record.end).trim().startsWith("{")) continue;
          const recordOpen = out.indexOf("{", record.valueStart);
          for (const e of objectRanges(out, recordOpen).reverse()) {
            const to = out.slice(e.valueStart, e.end).trim().match(/^["'`]([^"'`]+)["'`]$/)?.[1];
            const bad = !locales.includes(e.key) || (key === "fallback" && (e.key === defaultLocale || (to !== undefined && !locales.includes(to))));
            if (bad) out = setProperty(out, recordOpen, e.key, undefined);
          }
          if (!objectRanges(out, recordOpen).length) out = setProperty(out, i18nOpen, key, undefined);
        }
        if (settings.fallbackToDefault) {
          // Astro's fallback (redirect by default) answers untranslated pages; translations already set stay.
          const record = objectRanges(out, i18nOpen).find((e) => e.key === "fallback");
          const recordOpen = record && out.slice(record.valueStart, record.end).trim().startsWith("{") ? out.indexOf("{", record.valueStart) : -1;
          const have = recordOpen >= 0 ? objectRanges(out, recordOpen).map((e) => e.key) : [];
          const missing = locales.filter((l) => l !== defaultLocale && !have.includes(l));
          if (recordOpen >= 0) for (const l of missing) out = setProperty(out, recordOpen, l, q(defaultLocale));
          else if (missing.length && !record) out = setProperty(out, i18nOpen, "fallback", `{ ${missing.map((l) => `${key(l, q)}: ${q(defaultLocale)}`).join(", ")} }`);
        }
      }
    }
  }
  return out;
};

/** Reads `site` and `i18n` from astro.config source (literals only). */
/** astro.config with `call` first in `integrations` and `importLine` after the last import; null without defineConfig({ … }). */
export const addIntegration = (config: string, call: string, importLine: string) => {
  const open = astroConfigObject(config);
  if (open < 0) return null;
  const list = objectRanges(config, open).find((e) => e.key === "integrations");
  const bracket = list ? config.indexOf("[", list.valueStart) : -1;
  const ws = bracket >= 0 ? config.slice(bracket + 1).match(/^\s*/)![0] : "";
  const item = ws.includes("\n") ? `${ws.replace(/^\s*\n/, "\n")}${call},` : config[bracket + 1 + ws.length] === "]" ? call : `${call}, `;
  const text = bracket >= 0 && bracket < list!.end ? `${config.slice(0, bracket + 1)}${item}${config.slice(bracket + 1)}` : setProperty(config, open, "integrations", `[${call}]`);
  const imports = [...text.matchAll(/^import[^\n]*\n/gm)];
  const at = imports.length ? imports.at(-1)!.index! + imports.at(-1)![0].length : 0;
  return `${text.slice(0, at)}${importLine}\n${text.slice(at)}`;
};

export const readAstroConfig = (src: string) => {
  const open = astroConfigObject(src);
  const result: { site: string | null; i18n: { locales: string[]; defaultLocale: string; prefixDefaultLocale: boolean; manual?: boolean } | null } = { site: null, i18n: null };
  if (open < 0) return result;
  const entries = objectRanges(src, open);
  const text = (e?: Entry) => (e ? src.slice(e.valueStart, e.end).trim() : "");
  result.site = text(entries.find((e) => e.key === "site")).match(/^["'`]([^"'`]*)["'`]$/)?.[1] ?? null;
  const i18n = entries.find((e) => e.key === "i18n");
  if (i18n && text(i18n).startsWith("{")) {
    const inner = objectRanges(src, src.indexOf("{", i18n.valueStart));
    const locales = text(inner.find((e) => e.key === "locales"));
    const routing = text(inner.find((e) => e.key === "routing"));
    result.i18n = {
      // Object locales ({ path, codes }) count by their path.
      locales: locales.startsWith("[") ? localeItems(locales).map((i) => i.path) : [],
      defaultLocale: text(inner.find((e) => e.key === "defaultLocale")).match(/["'`]([^"'`]+)["'`]/)?.[1] ?? "",
      prefixDefaultLocale: /prefixDefaultLocale\s*:\s*true/.test(routing),
    };
    if (/^["'`]manual["'`]$/.test(routing)) result.i18n.manual = true;
  }
  return result;
};
