/**
 * Zero-config detection of an Astro site's content.
 *
 * Pages CMS reads a `.pages.yml` file. We read what Astro already has instead:
 * `src/content.config.ts` (or the legacy `src/content/config.ts`) and the entries
 * themselves. Only what Astro loads is a collection: `glob()` loaders, plus the
 * loader-less legacy collections and `src/content/` folders when astro.config sets
 * `legacy.collectionsBackwardsCompat` (Astro's own rules for that flag).
 * See https://docs.astro.build/en/guides/content-collections/
 */

import { slug } from "github-slugger";

export type TreeEntry = { path: string; type: "blob" | "tree"; sha: string; size?: number };

export type FieldType =
  | "string"
  | "text"
  | "number"
  | "boolean"
  | "date"
  | "image"
  | "select"
  | "reference"
  | "object"
  | "list"
  | "markdown";

export type Field = {
  name: string;
  type: FieldType;
  required?: boolean;
  default?: unknown;
  options?: string[];
  collection?: string;
  of?: Field;
  fields?: Field[];
};

export type Format = "yaml-frontmatter" | "json" | "yaml" | "toml";

/** The collection of the site's Markdown pages (src/pages), named so it can't clash with a content collection. */
export const PAGES_COLLECTION = "astro-pages";

export type Collection = {
  name: string;
  label: string;
  path: string;
  /** glob() pattern(s), relative to `path`; a leading `!` excludes. */
  pattern: string | string[];
  extension: string;
  format: Format;
  fields: Field[];
  primary: string;
  source: "config" | "folder";
  /**
   * Site data: a file() collection, many entries in one JSON/YAML/TOML file at `path/pattern`.
   * `part`: the entries sit under this key; `single`: the file (or part) is one entry with this id.
   */
  data?: { part?: string; single?: string };
};

export type Media = {
  name: string;
  label: string;
  input: string;
  output: string;
  /** Set from Configure site → Media; detected folders use the defaults. */
  link?: "site" | "relative" | "cdn" | "custom";
  base?: string;
  maxSizeMb?: number;
  types?: string[];
};

export type SiteSchema = {
  configPath: string | null;
  collections: Collection[];
  media: Media[];
};

export type ReadFile = (path: string) => Promise<string | null>;

export const CONFIG_FILES = ["src/content.config", "src/content/config"].flatMap((base) =>
  ["ts", "mts", "js", "mjs"].map((ext) => `${base}.${ext}`),
);
export const ASTRO_CONFIGS = ["ts", "mts", "js", "mjs", "cjs"].map((ext) => `astro.config.${ext}`);
// Astro's content (frontmatter + body) and data entry types.
const ENTRY_EXTENSIONS = ["md", "mdx", "markdown", "mdoc"];
const DATA_EXTENSIONS = ["json", "yaml", "yml", "toml"];
const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "avif", "svg"];
const MEDIA_CANDIDATES = [
  "public/images",
  "public/img",
  "public/uploads",
  "public/assets",
  "src/assets/images",
  "src/assets",
  "public",
];
const PRIMARY_CANDIDATES = ["title", "name", "label", "heading"];
const SAMPLE_SIZE = 5;

export const extensionOf = (path: string) => path.split("/").pop()!.split(".").slice(1).pop()?.toLowerCase() ?? "";

export const formatFor = (extension: string): Format =>
  extension === "json" ? "json" : extension === "yaml" || extension === "yml" ? "yaml" : extension === "toml" ? "toml" : "yaml-frontmatter";

/** Converts an Astro/micromatch-style glob (`**`, `*`, `{a,b}`, `[^_]`) to a RegExp. */
export const globToRegExp = (glob: string) => {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      // `**/` matches zero or more folders
      if (glob[i + 2] === "/") {
        out += "(?:.*/)?";
        i += 2;
      } else {
        out += ".*";
        i += 1;
      }
    } else if (c === "*") out += "[^/]*";
    else if (c === "?") out += "[^/]";
    else if (c === "{") out += "(?:";
    else if (c === "}") out += ")";
    else if (c === ",") out += "|";
    else if (c === "[") {
      const end = glob.indexOf("]", i);
      out += glob.slice(i, end + 1).replace("[!", "[^");
      i = end;
    } else out += c.replace(/[.+^$()|\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
};

/** Same as tinyglobby (used by glob()): any positive pattern matches and no `!` pattern does. */
export const matchesPattern = (pattern: string | string[], path: string) => {
  const all = [pattern].flat();
  const negated = all.filter((p) => p.startsWith("!") && !p.startsWith("!("));
  return all.some((p) => !negated.includes(p) && globToRegExp(p).test(path)) && !negated.some((p) => globToRegExp(p.slice(1)).test(path));
};

/** Astro's default entry id for a glob() entry: slugified path without extension, `/index` dropped. */
// shortcut: a `slug` field in the entry overrides the id in Astro; not read here, add it if references to such entries come up.
export const entryId = (relative: string) =>
  relative
    .replace(/\.[^./]+$/, "")
    .split("/")
    .map((s) => slug(s))
    .join("/")
    .replace(/\/index$/, "");

const normalizeDir = (path: string) => path.replace(/^\.\//, "").replace(/^\/|\/$/g, "");

/** Returns the source between the bracket at `start` and its match, skipping strings and comments. */
export const balanced = (src: string, start: number) => {
  const open = src[start];
  const close = open === "(" ? ")" : open === "[" ? "]" : "}";
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") {
      const quote = c;
      for (i++; i < src.length && src[i] !== quote; i++) if (src[i] === "\\") i++;
    } else if (c === "/" && src[i + 1] === "/") {
      i = src.indexOf("\n", i);
      if (i === -1) return null;
    } else if (c === "/" && src[i + 1] === "*") {
      i = src.indexOf("*/", i) + 1;
    } else if (c === open) depth++;
    else if (c === close && --depth === 0) return src.slice(start + 1, i);
  }
  return null;
};

/** Splits `a: x, b: y(1, 2)` at top-level commas. */
export const splitTopLevel = (src: string) => {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") current += c + src[++i];
      else {
        if (c === quote) quote = "";
        current += c;
      }
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      i = src.indexOf("\n", i);
      if (i === -1) break;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      i = src.indexOf("*/", i) + 1;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (c === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += c;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
};

/** Reads `key: value` pairs of an object literal body. Shorthand `key` maps to itself. */
const objectEntries = (body: string) =>
  splitTopLevel(body).flatMap((part) => {
    const m = part.match(/^(?:["']([^"']+)["']|([A-Za-z_$][\w$]*))\s*(?::\s*([\s\S]*))?$/);
    if (!m) return [];
    const key = m[1] ?? m[2];
    return [[key, (m[3] ?? key).trim()] as const];
  });

const stringLiteral = (src: string | undefined) => src?.match(/^\s*["'`]([^"'`$]*)["'`]/)?.[1];

/** String constants declared in the config, e.g. `export const BLOG_PATH = "src/content/posts"`. */
const stringConstants = (src: string) =>
  new Map([...src.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(["'`])([^"'`$]*)\2/g)].map((m) => [m[1], m[3]]));

/** Resolves a string literal or a template literal that only uses known constants. */
const resolveString = (src: string | undefined, constants: Map<string, string>) => {
  const value = stringLiteral(src);
  if (value !== undefined) return value;
  const template = src?.match(/^\s*`([^`]*)`/)?.[1];
  if (template === undefined) return constants.get(src?.trim() ?? "");
  const resolved = template.replace(/\$\{\s*([A-Za-z_$][\w$]*)\s*\}/g, (all, name) => constants.get(name) ?? all);
  return resolved.includes("${") ? undefined : resolved;
};

const callArgs = (src: string, callee: string) => {
  const idx = src.search(new RegExp(`(^|[^\\w.])${callee.replace(".", "\\.")}\\s*\\(`));
  if (idx === -1) return null;
  return balanced(src, src.indexOf("(", idx));
};

/** Maps one zod expression (`z.string().optional()`) to a field. */
export const zodToField = (name: string, expr: string): Field => {
  const required = !/\.(optional|nullish|default)\s*\(/.test(expr) && !/\.nullable\s*\(/.test(expr);
  const defaultMatch = expr.match(/\.default\s*\(\s*([^)]*)\)/);
  let defaultValue: unknown;
  if (defaultMatch) {
    try {
      defaultValue = JSON.parse(defaultMatch[1].replace(/'/g, '"'));
    } catch {
      // Non-literal defaults (e.g. `() => new Date()`) are left to Astro.
    }
  }
  const base = { name, required, ...(defaultValue !== undefined ? { default: defaultValue } : {}) };
  // `z\n  .string()` is common formatting; join the chain so prefixes match.
  const head = expr.replace(/\s+\./g, ".").replace(/^\s*z\./, "z.");

  if (/^reference\s*\(/.test(head)) return { ...base, type: "reference", collection: stringLiteral(callArgs(head, "reference")!) };
  if (/^image\s*\(/.test(head)) return { ...base, type: "image" };
  if (/^z\.enum\s*\(/.test(head)) {
    const list = callArgs(head, "z.enum") ?? "";
    const options = [...list.matchAll(/["'`]([^"'`]+)["'`]/g)].map((m) => m[1]);
    return { ...base, type: "select", options };
  }
  if (/^z\.array\s*\(/.test(head)) {
    const inner = callArgs(head, "z.array") ?? "z.string()";
    return { ...base, type: "list", of: zodToField(name, inner) };
  }
  if (/^z\.object\s*\(/.test(head)) {
    const body = callArgs(head, "z.object");
    const inner = body?.trim().startsWith("{") ? balanced(body.trim(), 0) : null;
    return { ...base, type: "object", fields: inner ? objectEntries(inner).map(([k, v]) => zodToField(k, v)) : [] };
  }
  if (/^z\.(coerce\.)?date\s*\(/.test(head)) return { ...base, type: "date" };
  if (/^z\.(coerce\.)?number\s*\(/.test(head)) return { ...base, type: "number" };
  if (/^z\.(coerce\.)?boolean\s*\(/.test(head)) return { ...base, type: "boolean" };
  if (/^z\.string\s*\(/.test(head)) return { ...base, type: "string" };
  // Unknown helpers (unions, custom schemas): editable as plain text.
  return { ...base, type: "string" };
};

type ParsedSchema = { fields: Field[]; loose: boolean };
type ConfigCollection = {
  name: string;
  base?: string;
  pattern?: string | string[];
  file?: string;
  /** Only for file(): the parser shapes Gitupcms writes. A custom parser makes the collection read-only. */
  part?: string;
  single?: string;
  /** The parse call of a recognized parser when it isn't JSON.parse, e.g. `yaml.load` (imported by the site). */
  reader?: string;
  customParser?: boolean;
  /** No loader: Astro only loads it with legacy.collectionsBackwardsCompat. */
  legacy?: "content" | "data";
  fields: Field[];
  /** Zod drops keys a declared schema does not list, unless it is loose. */
  schema: ParsedSchema | null;
  /** The `schema:` source as written. */
  schemaSource?: string;
};

/**
 * `[name, zod source]` per field when the schema is a plain `z.object({...})`
 * (optionally `({ image }) =>`), the only shape the config dialog rewrites. Else null.
 */
export const simpleShape = (schemaSource: string) => {
  const m = schemaSource.trim().match(/^(?:\(\s*\{\s*image\s*\}\s*\)\s*=>\s*\(?\s*)?z\.object\s*\(\s*\{/);
  if (!m) return null;
  const open = schemaSource.trim().indexOf("{", m[0].length - 1);
  const body = balanced(schemaSource.trim(), open);
  if (body == null) return null;
  const rest = schemaSource.trim().slice(open + body.length + 2).replace(/[\s,)]/g, "");
  if (rest || /(^|,)\s*\.\.\./.test(body)) return null;
  return objectEntries(body).map(([name, expr]) => [name, expr] as [string, string]);
};

/** `{ a: z.string(), ...base.shape }`: fields of an object literal, spreads of other schemas included. */
const shapeFields = (src: string, body: string, depth: number): Field[] =>
  splitTopLevel(body).flatMap((part) => {
    const spread = part.match(/^\.\.\.\s*([A-Za-z_$][\w$]*)\.shape$/);
    if (spread) return schemaOf(src, spread[1], depth + 1)?.fields ?? [];
    return objectEntries(part).map(([k, v]) => zodToField(k, v));
  });

const mergeFields = (base: Field[], extra: Field[]) => [...base.filter((f) => !extra.some((e) => e.name === f.name)), ...extra];

/**
 * Reads a collection schema: `z.object({...})`, `z.looseObject`, a schema held in a
 * variable, and the chain methods that change its keys (extend, pick, omit, partial, loose).
 */
const schemaOf = (src: string, expr: string, depth = 0): ParsedSchema | null => {
  if (depth > 8) return null;
  let s = expr.trim().replace(/\s+\./g, ".");
  const arrow = s.match(/^(?:async\s*)?\(?[^)=]*\)?\s*=>\s*/);
  if (arrow) s = s.slice(arrow[0].length).replace(/^\(\s*/, "");

  let schema: ParsedSchema | null;
  let rest: string;
  const head = s.match(/^z\.(object|looseObject|strictObject)\s*\(/);
  if (head) {
    const open = head[0].length - 1;
    const args = balanced(s, open) ?? "";
    const shape = args.trim().startsWith("{") ? balanced(args.trim(), 0) : null;
    schema = { fields: shape ? shapeFields(src, shape, depth) : [], loose: head[1] === "looseObject" };
    rest = s.slice(open + args.length + 2);
  } else {
    const id = s.match(/^[A-Za-z_$][\w$]*/)?.[0];
    const def = id && src.match(new RegExp(`(?:const|let|var)\\s+${id.replace(/\$/g, "\\$")}\\s*=\\s*`));
    if (!id || !def) return null;
    schema = schemaOf(src, src.slice(def.index! + def[0].length), depth + 1);
    rest = s.slice(id.length);
  }
  if (!schema) return null;

  for (let m = rest.match(/^\s*\.(\w+)\s*\(/); m; m = rest.match(/^\s*\.(\w+)\s*\(/)) {
    const open = m[0].length - 1;
    const args = balanced(rest, open) ?? "";
    rest = rest.slice(open + args.length + 2);
    const obj = args.trim().startsWith("{") ? balanced(args.trim(), 0) ?? "" : "";
    const keys = new Set(objectEntries(obj).map(([k]) => k));
    if (m[1] === "extend" || m[1] === "safeExtend") schema = { ...schema, fields: mergeFields(schema.fields, shapeFields(src, obj, depth)) };
    else if (m[1] === "merge") schema = { ...schema, fields: mergeFields(schema.fields, schemaOf(src, args, depth + 1)?.fields ?? []) };
    else if (m[1] === "pick") schema = { ...schema, fields: schema.fields.filter((f) => keys.has(f.name)) };
    else if (m[1] === "omit") schema = { ...schema, fields: schema.fields.filter((f) => !keys.has(f.name)) };
    else if (m[1] === "partial") schema = { ...schema, fields: schema.fields.map((f) => (!keys.size || keys.has(f.name) ? { ...f, required: false } : f)) };
    else if (m[1] === "passthrough" || m[1] === "loose" || m[1] === "catchall") schema = { ...schema, loose: true };
    else if (m[1] === "strict" || m[1] === "strip") schema = { ...schema, loose: false };
    // refine, transform, describe... leave the keys alone.
  }
  return schema;
};

const stringList = (src: string | undefined, constants: Map<string, string>) =>
  src?.trim().startsWith("[")
    ? splitTopLevel(balanced(src.trim(), 0) ?? "").flatMap((p) => resolveString(p, constants) ?? [])
    : resolveString(src, constants);

/**
 * file() parsers Gitupcms understands: `(text) => JSON.parse(text).part` and
 * `(text) => ({ id: JSON.parse(text).part })`, with JSON.parse or any parse/load call
 * the site imports (`yaml.load`, `parse` from smol-toml...). Anything else is custom.
 */
const fileParser = (args: string) => {
  const parser = args.match(/parser\s*:\s*\(?\s*([A-Za-z_$][\w$]*)\s*\)?\s*=>\s*([\s\S]*?)\s*\}?\s*$/);
  if (!/parser\s*:/.test(args)) return {};
  if (!parser) return { customParser: true };
  const [, arg, body] = parser;
  const call = `(JSON\\.parse|(?:[A-Za-z_$][\\w$]*\\.)?(?:parse|load)(?:Yaml|Toml|YAML|TOML)?)`;
  const read = `${call}\\(\\s*${arg}\\s*\\)(?:\\.([A-Za-z_$][\\w$]*)|\\[\\s*["']([^"']+)["']\\s*\\])?`;
  const list = body.match(new RegExp(`^${read}$`));
  const reader = (fn: string) => (fn === "JSON.parse" ? {} : { reader: fn });
  if (list) return { part: list[2] ?? list[3], ...reader(list[1]) };
  const single = body.match(new RegExp(`^\\(\\s*\\{\\s*(?:([A-Za-z_$][\\w$]*)|["']([^"']+)["'])\\s*:\\s*${read}\\s*,?\\s*\\}\\s*\\)$`));
  if (single) return { single: single[1] ?? single[2], part: single[4] ?? single[5], ...reader(single[3]) };
  return { customParser: true };
};

/** Where `astro sync` writes a collection's JSON Schema; sites commit it to show code-built schemas exactly. */
export const astroSchemaPath = (collection: string) => `.astro/collections/${collection}.schema.json`;

// JSON Schema can't tell these apart from plain strings (image(), reference(), long text), so the source's guess stays.
const STRING_LIKE: FieldType[] = ["string", "text", "image", "reference", "select", "date", "markdown"];

/**
 * Fields from Astro's generated JSON Schema of a collection (zod's input shape, so variables,
 * spreads and extend() are already resolved). `hints` are the fields read from the source.
 */
export const jsonSchemaFields = (root: any, hints: Field[] = []): Field[] | null => {
  const resolve = (s: any, depth = 0): any => {
    if (depth > 20 || !s || typeof s !== "object") return {};
    if (typeof s.$ref === "string" && s.$ref.startsWith("#/")) return resolve(s.$ref.slice(2).split("/").reduce((o: any, k: string) => o?.[k], root), depth + 1);
    // Nullable (`.nullable()`, `.optional()` in some versions): the non-null side.
    const options = (s.anyOf ?? s.oneOf)?.filter((o: any) => resolve(o, depth + 1).type !== "null");
    return options?.length === 1 ? { ...resolve(options[0], depth + 1), ...(s.default !== undefined ? { default: s.default } : {}) } : s;
  };
  const toField = (name: string, raw: any, required: boolean, hint?: Field): Field => {
    const s = resolve(raw);
    const base: Field = { name, type: "string", required, ...(s.default !== undefined ? { default: s.default } : {}) };
    if (Array.isArray(s.enum) && s.enum.length && s.enum.every((v: unknown) => typeof v === "string")) return { ...base, type: "select", options: s.enum };
    if (s.type === "boolean") return { ...base, type: "boolean" };
    if (s.type === "number" || s.type === "integer") return { ...base, type: "number" };
    if (s.type === "string" && /^date/.test(s.format ?? "")) return { ...base, type: "date" };
    if (s.type === "array") return { ...base, type: "list", of: toField(name, s.items, true, hint?.of) };
    if (s.type === "object" && s.properties) return { ...base, type: "object", fields: objectFields(s, hint?.fields) };
    return hint && STRING_LIKE.includes(hint.type) ? { ...hint, ...base, type: hint.type } : base;
  };
  const objectFields = (s: any, hints: Field[] = []): Field[] =>
    Object.entries(s.properties ?? {})
      .filter(([k]) => k !== "$schema")
      .map(([k, v]) => toField(k, v, (s.required ?? []).includes(k), hints.find((h) => h.name === k)));

  let top = resolve(root);
  // file() collections: `[item]` or `{ id: item }`.
  const list = (top.anyOf ?? top.oneOf)?.find((o: any) => resolve(o).type === "array");
  if (list) top = resolve(resolve(list).items);
  return top.type === "object" && top.properties ? objectFields(top, hints) : null;
};

/** Form data for a site data file: the one entry (single), or `{ entries: [...] }` with ids. */
export const readDataEntries = (collection: Pick<Collection, "data">, root: any): Record<string, any> => {
  const value = collection.data?.part ? root?.[collection.data.part] : root;
  if (collection.data?.single) return value ?? {};
  if (Array.isArray(value)) return { entries: value };
  return { entries: Object.entries(value ?? {}).map(([id, v]) => ({ id, ...(v as object) })) };
};

/** Writes form data back into the file's parsed root; other keys and the keyed-object shape are kept. */
export const writeDataEntries = (collection: Pick<Collection, "data">, root: any, form: Record<string, any>) => {
  const old = collection.data?.part ? root?.[collection.data.part] : root;
  let value: unknown = form;
  if (!collection.data?.single) {
    const entries: Record<string, any>[] = form.entries ?? [];
    value = old && !Array.isArray(old) && typeof old === "object" ? Object.fromEntries(entries.map(({ id, ...rest }) => [id, rest])) : entries;
  }
  return collection.data?.part ? { ...root, [collection.data.part]: value } : value;
};

/** Parses `defineCollection` calls and the exported `collections` map. */
export const parseContentConfig = (src: string): ConfigCollection[] => {
  const constants = stringConstants(src);
  const definitions = new Map<string, string>();
  for (const m of src.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*defineCollection\s*\(/g)) {
    const body = balanced(src, m.index! + m[0].length - 1);
    if (body) definitions.set(m[1], body);
  }

  const exportMatch = src.match(/export\s+const\s+collections\s*=\s*\{/);
  if (!exportMatch) return [];
  const exportBody = balanced(src, exportMatch.index! + exportMatch[0].length - 1) ?? "";

  return objectEntries(exportBody).flatMap(([name, value]): ConfigCollection[] => {
    const def = value.startsWith("defineCollection") ? callArgs(value, "defineCollection") : definitions.get(value);
    if (def == null) return [];
    const options = def.trim().startsWith("{") ? balanced(def.trim(), 0) ?? "" : "";
    const props = new Map(objectEntries(options));
    const schemaSrc = props.get("schema");
    const schema = schemaSrc ? schemaOf(src, schemaSrc) : null;
    const base = { name, fields: schema?.fields ?? [], schema, schemaSource: schemaSrc };

    const loader = props.get("loader") ?? "";
    if (/^glob\s*\(/.test(loader)) {
      const globOptions = new Map(objectEntries(balanced(callArgs(loader, "glob")!.trim(), 0) ?? ""));
      const dir = resolveString(globOptions.get("base"), constants);
      const pattern = stringList(globOptions.get("pattern"), constants);
      const patterns = Array.isArray(pattern) && pattern.length === 1 ? pattern[0] : pattern;
      // glob() of one named data file: Astro loads the whole file as one entry, parser-free in any format.
      if (dir !== undefined && typeof patterns === "string" && !/[*?{}[\]!]/.test(patterns) && DATA_EXTENSIONS.includes(extensionOf(patterns)))
        return [{ ...base, file: `${normalizeDir(dir)}/${patterns}`, single: entryId(patterns) }];
      return [{ ...base, base: dir === undefined ? undefined : normalizeDir(dir), pattern: patterns }];
    }
    if (/^file\s*\(/.test(loader)) return [{ ...base, file: resolveString(callArgs(loader, "file")!, constants), ...fileParser(callArgs(loader, "file")!) }];
    if (loader) return []; // Custom loaders (remote APIs, CMS SDKs) have no files to edit.
    return [{ ...base, legacy: stringLiteral(props.get("type")) === "data" ? "data" : "content" }];
  });
};

const isDate = (v: unknown) => v instanceof Date || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+Z?([+-]\d{2}:?\d{2})?)?$/.test(v));
const isImagePath = (v: unknown) =>
  typeof v === "string" && !/\s/.test(v) && IMAGE_EXTENSIONS.includes(extensionOf(v.split("?")[0]));

/** Guesses a field from a sample value. */
export const valueToField = (name: string, value: unknown): Field => {
  if (typeof value === "boolean") return { name, type: "boolean" };
  if (typeof value === "number") return { name, type: "number" };
  if (isDate(value)) return { name, type: "date" };
  if (isImagePath(value)) return { name, type: "image" };
  if (Array.isArray(value)) return { name, type: "list", of: valueToField(name, value.find((v) => v != null) ?? "") };
  if (value && typeof value === "object") {
    return { name, type: "object", fields: Object.entries(value).map(([k, v]) => valueToField(k, v)) };
  }
  if (typeof value === "string" && (value.includes("\n") || value.length > 120 || LONG_TEXT_NAMES.test(name))) return { name, type: "text" };
  return { name, type: "string" };
};

const LONG_TEXT_NAMES = /^(description|summary|excerpt|abstract|bio|intro|lead)$/i;

/**
 * `z.string()` says nothing about how a value is used, so look at the entries:
 * image paths get the image picker, long or multiline text (or a description-like
 * name) gets a textarea. Both still save a plain string.
 */
const refineString = (field: Field, values: unknown[]): Field => {
  if (field.type !== "string") return field;
  const filled = values.filter((v): v is string => typeof v === "string" && v.trim() !== "");
  if (filled.length && filled.every(isImagePath)) return { ...field, type: "image" };
  if (LONG_TEXT_NAMES.test(field.name) || filled.some((v) => v.includes("\n") || v.length > 120)) return { ...field, type: "text" };
  return field;
};

/** Adds fields seen in entries but missing from the declared schema. */
export const mergeSampleFields = (declared: Field[], samples: Record<string, unknown>[], extra = true) => {
  const fields = declared.map((f) => refineString(f, samples.map((s) => s[f.name])));
  if (!extra) return fields;
  const known = new Set(fields.map((f) => f.name));
  for (const sample of samples) {
    for (const [key, value] of Object.entries(sample)) {
      if (key === "body" || known.has(key) || value == null) continue;
      known.add(key);
      fields.push(valueToField(key, value));
    }
  }
  // A field with only empty samples should still show up, as plain text.
  for (const sample of samples) for (const key of Object.keys(sample)) {
    if (key !== "body" && !known.has(key)) {
      known.add(key);
      fields.push({ name: key, type: "string" });
    }
  }
  return fields;
};

const labelize = (name: string) => name.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** The field that names an entry. Unknown zod helpers (`z.record`, `z.any`) read as "string", so the samples must agree. */
const pickPrimary = (fields: Field[], samples: Record<string, unknown>[] = []) => {
  const text = fields.filter((f) => samples.every((s) => s[f.name] == null || typeof s[f.name] === "string"));
  return PRIMARY_CANDIDATES.find((c) => text.some((f) => f.name === c)) ?? text.find((f) => f.type === "string")?.name ?? "";
};

/** Files of a collection, in tree order. */
export const collectionFiles = (tree: TreeEntry[], collection: Pick<Collection, "path" | "pattern">) => {
  const prefix = `${collection.path}/`;
  return tree.filter((e) => e.type === "blob" && e.path.startsWith(prefix) && matchesPattern(collection.pattern, e.path.slice(prefix.length)));
};

const mostCommonExtension = (paths: string[], fallback: string) => {
  const counts = new Map<string, number>();
  for (const p of paths) counts.set(extensionOf(p), (counts.get(extensionOf(p)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallback;
};

export const isAstroProject = async (tree: TreeEntry[], readFile: ReadFile) => {
  if (tree.some((e) => ASTRO_CONFIGS.includes(e.path))) return true;
  const pkg = await readFile("package.json");
  if (!pkg) return false;
  try {
    const json = JSON.parse(pkg);
    return Boolean(json.dependencies?.astro || json.devDependencies?.astro);
  } catch {
    return false;
  }
};

export const detectMedia = (tree: TreeEntry[]): Media[] => {
  const dirs = new Set(tree.filter((e) => e.type === "tree").map((e) => e.path));
  const input = MEDIA_CANDIDATES.find((d) => dirs.has(d)) ?? "public/images";
  // Files in public/ are served from the site root; src/ assets are referenced by relative path.
  const output = input.startsWith("public") ? input.replace(/^public/, "") || "/" : input;
  return [{ name: "default", label: "Media", input, output }];
};

/**
 * Detects collections. `parseEntry` turns file text into an object (frontmatter
 * plus `body`), so this module stays free of YAML dependencies.
 */
export const detectSite = async (
  tree: TreeEntry[],
  readFile: ReadFile,
  parseEntry: (text: string, format: Format) => Record<string, unknown>,
): Promise<SiteSchema> => {
  const configPath = CONFIG_FILES.find((p) => tree.some((e) => e.path === p)) ?? null;
  const configSource = configPath ? await readFile(configPath) : null;
  const declared = configSource ? parseContentConfig(configSource) : [];

  const astroConfig = ASTRO_CONFIGS.find((p) => tree.some((e) => e.path === p));
  const legacyMode = /collectionsBackwardsCompat\s*:\s*true/.test((astroConfig && (await readFile(astroConfig))) || "");
  // Astro's legacy patterns: files and folders starting with `_` are skipped.
  const legacyPattern = (exts: string[]) => `**/[^_]*.{${exts.join(",")}}`;

  // Astro's own reading of each schema, when the site commits .astro/collections/.
  const exact = new Map<string, Field[]>();
  for (const c of declared) {
    const text = await readFile(astroSchemaPath(c.name));
    try {
      const fields = text ? jsonSchemaFields(JSON.parse(text), c.fields) : null;
      if (fields) exact.set(c.name, fields);
    } catch {
      // A broken schema file: fall back to reading the source.
    }
  }
  for (const c of declared) if (exact.has(c.name)) c.fields = exact.get(c.name)!;

  const dataFiles: { name: string; file: string; part?: string; single?: string; fields: Field[]; extra: boolean }[] = [];
  const candidates: { name: string; path: string; pattern: string | string[]; fields: Field[]; extra: boolean; source: Collection["source"] }[] = [];
  for (const c of declared) {
    const extra = !c.schema || c.schema.loose;
    if (c.legacy) {
      if (legacyMode) candidates.push({ name: c.name, path: `src/content/${c.name}`, pattern: legacyPattern(c.legacy === "data" ? DATA_EXTENSIONS : ENTRY_EXTENSIONS), fields: c.fields, extra, source: "config" });
      continue;
    }
    if (c.file) {
      const file = normalizeDir(c.file);
      // Custom parsers can't be written back.
      if (c.customParser || !file.includes("/") || !tree.some((e) => e.path === file)) continue;
      dataFiles.push({ name: c.name, file, part: c.part, single: c.single, fields: c.fields, extra });
      continue;
    }
    // shortcut: glob() without base or pattern is not editable yet.
    if (!c.base || !c.pattern) continue;
    candidates.push({ name: c.name, path: c.base, pattern: c.pattern, fields: c.fields, extra, source: "config" });
  }

  // Legacy mode with no content-layer collection: Astro makes a collection of each src/content folder.
  if (legacyMode && !declared.some((c) => !c.legacy)) {
    const named = new Set(candidates.map((c) => c.name));
    const folders = new Set(tree.flatMap((e) => e.path.match(/^src\/content\/([^/]+)\//)?.slice(1) ?? []));
    for (const folder of [...folders].sort()) {
      if (named.has(folder) || /^[_.]/.test(folder)) continue;
      candidates.push({ name: folder, path: `src/content/${folder}`, pattern: legacyPattern(ENTRY_EXTENSIONS), fields: [], extra: true, source: "folder" });
    }
  }

  // Markdown pages (src/pages/*.md, *.mdx) are edited like entries; the Pages screen lists them with the .astro pages.
  if (tree.some((e) => e.type === "blob" && /^src\/pages\/(?!(.*\/)?_).+\.mdx?$/.test(e.path)))
    candidates.push({ name: PAGES_COLLECTION, path: "src/pages", pattern: ["**/[^_]*.{md,mdx}", "!**/_*/**"], fields: [], extra: true, source: "folder" });

  const collections: Collection[] = [];
  for (const c of candidates) {
    const files = collectionFiles(tree, c);
    const patternExt = [c.pattern].flat()[0].match(/\.([a-z]+)$/)?.[1];
    const extension = mostCommonExtension(files.map((f) => f.path), patternExt ?? "md");
    const format = formatFor(extension);
    const samples: Record<string, unknown>[] = [];
    for (const file of files.filter((f) => extensionOf(f.path) === extension).slice(0, SAMPLE_SIZE)) {
      const text = await readFile(file.path);
      if (text == null) continue;
      try {
        samples.push(parseEntry(text, format));
      } catch {
        // A broken entry should not hide the collection.
      }
    }
    const fields = mergeSampleFields(c.fields, samples, c.extra);
    if (format === "yaml-frontmatter") fields.push({ name: "body", type: "markdown" });
    collections.push({
      name: c.name,
      label: c.name === PAGES_COLLECTION ? "Pages" : labelize(c.name),
      path: c.path,
      pattern: c.pattern,
      extension,
      format,
      fields,
      primary: pickPrimary(fields, samples),
      source: c.source,
    });
  }

  for (const d of dataFiles) {
    const format = formatFor(extensionOf(d.file));
    const data = { part: d.part, single: d.single };
    let samples: Record<string, unknown>[] = [];
    try {
      const text = await readFile(d.file);
      const form = text == null ? {} : readDataEntries({ data }, parseEntry(text, format));
      samples = d.single ? [form] : (form.entries ?? []).slice(0, SAMPLE_SIZE * 4);
    } catch {
      // A broken data file should not hide the collection.
    }
    const fields = mergeSampleFields(d.fields, samples, d.extra);
    if (!d.single && !fields.some((f) => f.name === "id")) fields.unshift({ name: "id", type: "string", required: true });
    const slash = d.file.lastIndexOf("/");
    collections.push({
      name: d.name,
      label: labelize(d.name),
      path: d.file.slice(0, slash),
      pattern: d.file.slice(slash + 1),
      extension: extensionOf(d.file),
      format,
      fields,
      primary: pickPrimary(fields.filter((f) => f.name !== "id"), samples) || "id",
      source: "config",
      data,
    });
  }

  return { configPath, collections, media: detectMedia(tree) };
};
