/**
 * Page body editing with Astro components (AI Editor → Components): what sits in a page's main body, and adding a
 * component there as `<Name … />` plus its import. Works on the source with the Astro compiler, so the rest of the
 * file stays byte for byte as it was. The layout (header, footer) is not touched.
 */
import { parse } from "@astrojs/compiler-rs";
import { TextError } from "./i18n.ts";

type Node = any;
export type Block = { label: string; /** A component (`<Hero />`), not markup or text. */ component: boolean; start: number; end: number; props: { name: string; value: string }[] };

const nameOf = (el: Node): string => el.openingElement?.name?.name ?? "";
const significant = (n: Node) => n.type !== "AstroComment" && !(n.type === "JSXText" && !n.value.trim());
const imports = (ast: Node): Node[] => ast.frontmatter.program.body.filter((n: Node) => n.type === "ImportDeclaration");

/** The element a page's components go in: the layout element, or its <main> when that is all it holds. */
const bodyOf = (src: string) => {
  const { ast } = parse(src);
  let el: Node = ast.body.find((n: Node) => n.type === "JSXElement");
  // Only a layout's slot is a body: a page that is one component (<Home />) renders its own content.
  const from = el && imports(ast).find((i) => i.specifiers.some((s: Node) => s.local.name === nameOf(el)))?.source.value;
  if (!el || (!/^[a-z]/.test(nameOf(el)) && !/layout/i.test(from ?? ""))) return null;
  // A layout's inline JSON-LD <script> or <style> next to its <main> doesn't count.
  const only = el.children.filter((n: Node) => significant(n) && !(n.type === "JSXElement" && /^(script|style)$/.test(nameOf(n))));
  if (only.length === 1 && only[0].type === "JSXElement" && nameOf(only[0]) === "main") el = only[0];
  return { ast, el, blocks: el.children.filter(significant) as Node[] };
};

/** Where block `n` starts with the comments right above it (`<!-- FAQ -->`, no blank line between), which go with it. */
const leadStart = (src: string, el: Node, n: Node) => {
  let start = n.start;
  for (let i = el.children.indexOf(n) - 1; i >= 0; i--) {
    const c = el.children[i];
    if (c.type === "JSXText" && !c.value.trim()) continue;
    if (c.type !== "AstroComment" || !/^[ \t]*(\r?\n)?[ \t]*$/.test(src.slice(c.end, start))) break;
    start = c.start;
  }
  return start;
};

/** The .astro file a page that is one component (`<Home … />`) renders, so its body is edited there; else null. */
export const pageComponent = (file: string, src: string) => {
  const { ast } = parse(src);
  const el: Node = ast.body.find((n: Node) => n.type === "JSXElement");
  const from = el && imports(ast).find((i) => i.specifiers.some((s: Node) => s.local.name === nameOf(el)))?.source.value;
  const path = from ? importedPath(file, from) : "";
  return path.endsWith(".astro") ? path : null;
};

/** The blocks of a page's body, in order; null when the page has no layout body to add to. */
export const pageBlocks = (src: string): Block[] | null =>
  bodyOf(src)?.blocks.map((n) => ({
    label: n.type === "JSXElement" ? nameOf(n) : n.type === "JSXText" ? n.value.trim().slice(0, 40) : src.slice(n.start, n.end).replace(/\s+/g, " ").slice(0, 40),
    component: n.type === "JSXElement" && /^[A-Z]/.test(nameOf(n)),
    start: n.start,
    end: n.end,
    // Only plain string attributes (class="x") can be edited as text; {expressions} are left alone.
    props: n.type === "JSXElement" ? n.openingElement.attributes.filter((a: Node) => a.type === "JSXAttribute" && typeof a.value?.value === "string").map((a: Node) => ({ name: a.name.name, value: a.value.value })) : [],
  })) ?? null;

/** The HTML tag of a page's body element (main, …), so the preview can find it; null when it is the layout. */
export const bodyTag = (src: string) => {
  const el = bodyOf(src)?.el;
  return el && /^[a-z]/.test(nameOf(el)) ? nameOf(el) : null;
};

/** A component's required props (from `interface Props` or `type Props = {…}`), with their type node. */
export const requiredProps = (src: string): { name: string; type: Node }[] => {
  const body = parse(src).ast.frontmatter.program.body as Node[];
  const decl = body.map((n) => (n.type === "ExportNamedDeclaration" ? n.declaration : n)).find((n) => n && (n.type === "TSInterfaceDeclaration" || n.type === "TSTypeAliasDeclaration") && n.id.name === "Props");
  const members: Node[] = decl?.type === "TSInterfaceDeclaration" ? decl.body.body : decl?.typeAnnotation?.type === "TSTypeLiteral" ? decl.typeAnnotation.members : [];
  return members.filter((m) => m.type === "TSPropertySignature" && !m.optional && m.key?.name).map((m) => ({ name: m.key.name, type: m.typeAnnotation?.typeAnnotation }));
};

/** Names a page's frontmatter declares (imports, consts, destructured props). */
const declared = (ast: Node) => {
  const names = new Set<string>();
  const add = (p: Node): void => {
    if (!p) return;
    if (p.type === "Identifier") names.add(p.name);
    else if (p.type === "ObjectPattern") p.properties.forEach((x: Node) => add(x.value ?? x.argument));
    else if (p.type === "ArrayPattern") p.elements.forEach(add);
    else if (p.type === "AssignmentPattern") add(p.left);
    else if (p.type === "RestElement") add(p.argument);
  };
  for (const n of ast.frontmatter.program.body as Node[]) {
    if (n.type === "ImportDeclaration") n.specifiers.forEach((s: Node) => names.add(s.local.name));
    const d = n.type === "ExportNamedDeclaration" ? n.declaration : n;
    if (d?.type === "VariableDeclaration") d.declarations.forEach((v: Node) => add(v.id));
    if (d?.type === "FunctionDeclaration" && d.id) names.add(d.id.name);
  }
  return names;
};

const humanize = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

/** A placeholder for a required prop, or null when there is no safe one (the component then can't be added). */
const propValue = (name: string, type: Node, page: Set<string>): string | null => {
  // The page's own value (locale, …) first.
  if (page.has(name)) return `{${name}}`;
  const literal = type?.type === "TSLiteralType" ? type : type?.type === "TSUnionType" ? type.types.find((t: Node) => t.type === "TSLiteralType") : null;
  if (literal) return typeof literal.literal.value === "string" ? JSON.stringify(literal.literal.value) : `{${JSON.stringify(literal.literal.value)}}`;
  // A made-up image or link address would break the page (or its build): those need a real one.
  if (type?.type === "TSStringKeyword") return /^(src|href|url|image)$|(Src|Url|Href|Image)$/.test(name) ? null : JSON.stringify(humanize(name));
  if (type?.type === "TSNumberKeyword") return "{0}";
  if (type?.type === "TSBooleanKeyword") return "{false}";
  if (type?.type === "TSArrayType") return "{[]}";
  return null;
};

/** The required props a component needs that a page can't fill in. */
export const missingProps = (pageSrc: string, compSrc: string) => {
  const page = declared(parse(pageSrc).ast);
  return requiredProps(compSrc)
    .filter((p) => propValue(p.name, p.type, page) == null)
    .map((p) => p.name);
};

const relative = (from: string, to: string) => {
  const a = from.split("/").slice(0, -1);
  const b = to.split("/");
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const up = a.slice(i).map(() => "..");
  return (up.length ? up : ["."]).concat(b.slice(i)).join("/");
};

/** The repo path an import in `file` points at ("@/" is src/, as in Astro's starter tsconfig). shortcut: other aliases aren't resolved. */
export const importedPath = (file: string, spec: string) =>
  spec.startsWith("@/") ? `src/${spec.slice(2)}` : spec.startsWith(".") ? decodeURI(new URL(spec, `file:///${file}`).pathname.slice(1)) : spec;

/** The .astro files a file imports, as repo paths. */
export const astroImports = (file: string, src: string) => {
  try {
    return imports(parse(src).ast)
      .map((i) => importedPath(file, i.source.value))
      .filter((p) => p.endsWith(".astro"));
  } catch {
    return [];
  }
};

/** "src/components/hero-section.astro" → "HeroSection". */
export const componentName = (path: string) =>
  path
    .split("/")
    .pop()!
    .replace(/\.astro$/, "")
    .replace(/(^|[-_.\s]+)(\w)/g, (_, __, c) => c.toUpperCase())
    .replace(/^[^A-Za-z_$]/, "C$&");

const lineIndent = (src: string, at: number) => {
  const prefix = src.slice(src.lastIndexOf("\n", at - 1) + 1, at);
  return /^\s*$/.test(prefix) ? prefix : null;
};

/**
 * Adds `<Component … />` to a page's body before block `index` (at the end when past the last) and imports it.
 * Throws when the page has no layout body or the component needs props the page can't give.
 */
export const insertComponent = (pageSrc: string, pagePath: string, compPath: string, compSrc: string, index: number) => {
  const body = bodyOf(pageSrc);
  if (!body) throw new TextError("visual.err.noBodyAdd");
  const { ast, el, blocks } = body;
  const names = declared(ast);
  const props = requiredProps(compSrc).map((p) => [p.name, propValue(p.name, p.type, names)] as const);
  const missing = props.filter(([, v]) => v == null).map(([n]) => n);
  if (missing.length) throw new TextError("visual.err.needsProps", { name: compPath.split("/").pop()!, list: missing.join(", ") });

  const specs = imports(ast);
  const existing = specs.find((i) => importedPath(pagePath, i.source.value) === compPath)?.specifiers.find((s: Node) => s.type === "ImportDefaultSpecifier")?.local.name;
  let name = existing ?? componentName(compPath);
  for (let n = 2; !existing && names.has(name); n++) name = `${componentName(compPath)}${n}`;
  const tag = `<${name}${props.map(([n, v]) => ` ${n}=${v}`).join("")} />`;

  // The template first: the import goes above it, so its offsets stay valid.
  let out = pageSrc;
  const at = blocks[index];
  if (el.openingElement.selfClosing) {
    const open = el.openingElement;
    out = `${out.slice(0, open.start)}${out.slice(open.start, open.end).replace(/\s*\/>$/, ">")}${tag}</${nameOf(el)}>${out.slice(open.end)}`;
  } else if (at) {
    const start = leadStart(out, el, at);
    const indent = lineIndent(out, start);
    out = `${out.slice(0, start)}${tag}${indent != null ? `\n${indent}` : ""}${out.slice(start)}`;
  } else {
    const close = el.closingElement.start;
    const indent = lineIndent(out, close);
    const last = blocks.at(-1);
    const inner = (last && lineIndent(out, last.start)) ?? `${indent ?? ""}  `;
    out = indent != null ? `${out.slice(0, close - indent.length)}${inner}${tag}\n${out.slice(close - indent.length)}` : `${out.slice(0, close)}${tag}${out.slice(close)}`;
  }
  if (existing) return out;

  const alias = specs.some((i) => i.source.value.startsWith("@/"));
  const source = alias ? `@/${compPath.replace(/^src\//, "")}` : relative(pagePath, compPath);
  const quote = specs[0] ? pageSrc[specs[0].source.start] : '"';
  const semi = specs.length ? pageSrc[specs.at(-1).end - 1] === ";" : true;
  const line = `import ${name} from ${quote}${source}${quote}${semi ? ";" : ""}`;
  if (specs.length) return `${out.slice(0, specs.at(-1).end)}\n${line}${out.slice(specs.at(-1).end)}`;
  if (/^---\r?\n/.test(out)) return out.replace(/^---\r?\n/, (m) => `${m}${line}\n`);
  return `---\n${line}\n---\n\n${out}`;
};

/**
 * Moves block `from` of a page's body to before block `to` (`to` = count: the end). The blocks swap places in the
 * source with the comments right above them; the text between them (indents, blank lines) stays where it was.
 */
export const moveBlock = (pageSrc: string, from: number, to: number) => {
  const body = bodyOf(pageSrc);
  if (!body) throw new TextError("visual.err.noBody");
  const { el } = body;
  const blocks = body.blocks.map((b) => ({ start: leadStart(pageSrc, el, b), end: b.end }));
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= blocks.length || to < 0 || to > blocks.length) throw new TextError("visual.err.noBlock");
  const order = blocks.map((_, i) => i);
  order.splice(to > from ? to - 1 : to, 0, ...order.splice(from, 1));
  let out = pageSrc.slice(0, blocks[0].start);
  blocks.forEach((b, i) => (out += pageSrc.slice(blocks[order[i]].start, blocks[order[i]].end) + pageSrc.slice(b.end, blocks[i + 1]?.start ?? b.end)));
  return out + pageSrc.slice(blocks.at(-1)!.end);
};

/**
 * Removes block `index` of a page's body with the comments right above it and its own line. A component's import goes
 * too when nothing else on the page uses it.
 */
export const removeBlock = (pageSrc: string, index: number) => {
  const body = bodyOf(pageSrc);
  if (!body) throw new TextError("visual.err.noBody");
  const block = body.blocks[index];
  if (!block) throw new TextError("visual.err.noBlock");
  const start = leadStart(pageSrc, body.el, block);
  const indent = lineIndent(pageSrc, start);
  const line = indent != null && /^[ \t]*\r?\n/.test(pageSrc.slice(block.end));
  const cutFrom = line ? start - indent!.length : start;
  const cutTo = line ? block.end + pageSrc.slice(block.end).indexOf("\n") + 1 : block.end;
  let out = pageSrc.slice(0, cutFrom) + pageSrc.slice(cutTo);
  const name = block.type === "JSXElement" ? nameOf(block) : null;
  const used = name && new RegExp(`<${name}[\\s/>.]|\\{${name}[\\s}.]`).test(out);
  if (name && !used) {
    const spec = imports(body.ast).find((i) => i.specifiers.length === 1 && i.specifiers[0].type === "ImportDefaultSpecifier" && i.specifiers[0].local.name === name);
    if (spec) out = out.slice(0, spec.start) + out.slice(spec.end).replace(/^\r?\n/, "");
  }
  return out;
};

/** Sets (or, with value null, removes) the string attribute `name` on block `index`: `<Comments width="64rem" />`. */
export const setBlockProp = (pageSrc: string, index: number, name: string, value: string | null) => {
  const block = bodyOf(pageSrc)?.blocks[index];
  if (block?.type !== "JSXElement") throw new TextError("visual.err.noComponent");
  if (!/^[A-Za-z_][\w:.-]*$/.test(name) || (value !== null && /["\n\r]/.test(value))) throw new TextError("visual.err.propName");
  const open = block.openingElement;
  const attr = open.attributes.find((a: Node) => a.type === "JSXAttribute" && a.name.name === name);
  if (attr && typeof attr.value?.value !== "string" && attr.value) throw new TextError("visual.err.propExpression", { name });
  const text = value === null ? "" : `${name}="${value}"`;
  if (attr) return pageSrc.slice(0, value === null ? pageSrc.slice(0, attr.start).trimEnd().length : attr.start) + text + pageSrc.slice(attr.end);
  if (value === null) return pageSrc;
  const at = open.attributes.at(-1)?.end ?? open.name.end;
  return `${pageSrc.slice(0, at)} ${text}${pageSrc.slice(at)}`;
};

/**
 * The site's own container class: the first plain class rule in its CSS that centres a limited width
 * (`.shell { width: min(90rem, …); margin-inline: auto }`); else Tailwind's `container`.
 */
export const containerClass = (css: string[]) => {
  for (const m of css.join("\n").matchAll(/(?:^|\})\s*\.([A-Za-z][\w-]*)\s*\{([^}]*)\}/g))
    if (/margin(-inline)?\s*:\s*(0\s+)?auto/.test(m[2]) && /(^|[;\s])(max-)?width\s*:/.test(m[2])) return m[1];
  return "container";
};

/** A new page from another: same frontmatter and layout, an empty body, and no imports of the components it held. */
export const newPageSource = (templateSrc: string) => {
  const body = bodyOf(templateSrc);
  if (!body) throw new TextError("visual.err.noBodyStart");
  const { ast, el } = body;
  if (el.openingElement.selfClosing) return templateSrc;
  const close = el.closingElement.start;
  const indent = lineIndent(templateSrc, close);
  const emptied = `${templateSrc.slice(0, el.openingElement.end)}${indent != null ? `\n${indent}` : ""}${templateSrc.slice(close)}`;
  const template = emptied.slice(ast.frontmatter.end || 0);
  // Back to front, so earlier offsets stay valid.
  let out = emptied;
  for (const i of imports(ast).reverse()) {
    if (!/\.astro$/.test(i.source.value) || i.specifiers.some((s: Node) => new RegExp(`\\b${s.local.name}\\b`).test(template))) continue;
    out = `${out.slice(0, i.start)}${out.slice(i.end).replace(/^[ \t]*\r?\n/, "")}`;
  }
  return out;
};
