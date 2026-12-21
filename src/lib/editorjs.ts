/**
 * Markdown <-> Editor.js blocks conversion. DOM-free so it also runs in node
 * tests and the public site bundle.
 */

import { marked } from "marked";

export type OutputBlock = { type: string; data: Record<string, any> };

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const escapeAttr = (text: string) => escapeHtml(text).replace(/"/g, "&quot;");

const COLOR = String.raw`#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%/]+\)|var\(--[\w-]+\)|[a-zA-Z]+`;
const COLOR_SPAN = new RegExp(`^<span style="color: (${COLOR});">$`);

/** The editor's swatches: Tailwind 4's own palette, so a picked color becomes its class on a Tailwind site. */
export const PALETTE: Record<string, string> = {
  "#000000": "black",
  "#6a7282": "gray-500",
  "#e7000b": "red-600",
  "#f54900": "orange-600",
  "#d08700": "yellow-600",
  "#00a63e": "green-600",
  "#0092b8": "cyan-600",
  "#155dfc": "blue-600",
  "#7f22fe": "violet-600",
  "#e60076": "pink-600",
  "#ffffff": "white",
};
const COLOR_CLASS = /<span class="text-(?:\[(#[0-9a-fA-F]{3,8})\]|([a-z]+(?:-\d+)?))">/;
const classColor = (match: RegExpExecArray | string[] | null) => match && (match[1] ?? Object.keys(PALETTE).find((hex) => PALETTE[hex] === match[2]) ?? null);
/** Opening tag of colored text: a Tailwind class where the site builds them, else a style. Tailwind reads classes from Markdown too. */
const colorTag = (color: string, tailwind: boolean) =>
  tailwind && color.startsWith("#") ? `<span class="text-${PALETTE[color.toLowerCase()] ?? `[${color.toLowerCase()}]`}">` : `<span style="color: ${color};">`;

/** True when a site's package.json has Tailwind 4 (it finds classes in every source file, content included). */
export const hasTailwind4 = (packageJson: string | null | undefined) =>
  /"@tailwindcss\/(?:vite|postcss)"\s*:|"tailwindcss"\s*:\s*"[\^~>=\s]*4\b/.test(packageJson ?? "");

/**
 * A button is a styled link, so it looks like one on any site without CSS of its own. The style is kept with the
 * block: a button written with an older style still opens in the editor.
 */
export const BUTTON_STYLE =
  "display:inline-block;padding:0.75em 1.5em;border:1px solid currentColor;border-radius:0.5em;background:var(--primary,#111827);color:var(--primary-foreground,#ffffff);font-weight:600;line-height:1.2;text-decoration:none";
/** The same button for Tailwind 4 sites. "!": it wins over the link styles of the page's own body text. */
export const BUTTON_CLASS =
  "gitupcms-button inline-block rounded-lg border border-current bg-[var(--primary,#111827)] px-6 py-3 leading-tight font-semibold text-[color:var(--primary-foreground,#ffffff)]! no-underline!";
const BUTTON_TAG = /^<a class="(gitupcms-button(?: [^"]*)?)" href="([^"]*)"(?: style="([^"]*)")?>$/;

/** A link a button may use (web, mail, phone, or a place on the site), or null. "example.com" becomes https. */
export const buttonLink = (value: string): string | null => {
  const link = value.trim();
  if (!link || /[\s"<>]/.test(link)) return null;
  if (/^(?:https?:\/\/.|mailto:.|tel:.|\/|#|\?|\.{1,2}\/)/i.test(link)) return link;
  return /^[\w-]+(?:\.[\w-]+)+(?:[/?#].*)?$/.test(link) ? `https://${link}` : null;
};

const inlineToHtml = (tokens: any[], cell = false): string => {
  let out = "";
  let colors = 0;
  for (const token of tokens ?? []) {
    switch (token.type) {
      case "text":
        out += token.tokens?.length ? inlineToHtml(token.tokens) : escapeHtml(token.text ?? "");
        break;
      case "escape":
        out += escapeHtml(token.text ?? "");
        break;
      case "strong":
        out += `<b>${inlineToHtml(token.tokens ?? [{ type: "text", text: token.text }])}</b>`;
        break;
      case "em":
        out += `<i>${inlineToHtml(token.tokens ?? [{ type: "text", text: token.text }])}</i>`;
        break;
      case "codespan":
        out += `<code class="inline-code">${escapeHtml(token.text ?? "")}</code>`;
        break;
      case "link": {
        if (token.title) throw new Error("link title is not supported");
        const inner = inlineToHtml(token.tokens ?? [{ type: "text", text: token.text }]);
        out += `<a href="${escapeAttr(token.href ?? "")}">${inner}</a>`;
        break;
      }
      case "html": {
        const raw = String(token.raw ?? token.text ?? "");
        const color = COLOR_SPAN.exec(raw)?.[1] ?? classColor(COLOR_CLASS.exec(raw));
        if (color) {
          out += `<font style="color: ${color};">`;
          colors++;
        } else if (raw === "</span>" && colors > 0) {
          out += "</font>";
          colors--;
        } else if (cell && raw === "<br />") out += "<br>";
        else throw new Error("inline HTML is not supported");
        break;
      }
      default:
        throw new Error(`unsupported inline token: ${token.type}`);
    }
  }
  if (colors) throw new Error("unclosed color");
  return out;
};

const tokenInlineToHtml = (token: any): string =>
  inlineToHtml(token.tokens ?? [{ type: "text", text: token.text ?? "" }]);

const listItemToEditor = (item: any, task = false): any => {
  // Editor.js checklists cannot mix checkbox and plain items, and its nested items share the list's style.
  if (Boolean(item.task) !== task) throw new Error("mixed task lists are not supported");
  let content = "";
  const children: any[] = [];
  for (const token of item.tokens ?? []) {
    if (token.type === "checkbox") continue;
    if (token.type === "list") children.push(...token.items.map((i: any) => listItemToEditor(i, task)));
    else if (token.type === "text" || token.type === "paragraph") {
      const html = tokenInlineToHtml(token);
      content += content ? `<br>${html}` : html;
    } else {
      throw new Error(`unsupported list item token: ${token.type}`);
    }
  }
  return { content, meta: task ? { checked: Boolean(item.checked) } : {}, items: children };
};

/** Converts markdown to Editor.js blocks; throws on syntax it cannot represent. */
export const markdownToBlocks = (md: string): OutputBlock[] => {
  if (!md.trim()) return [];
  const blocks: OutputBlock[] = [];
  for (const token of marked.lexer(md) as any[]) {
    switch (token.type) {
      case "space":
        break;
      case "paragraph": {
        if (/^\s*(?:import|export)\b/m.test(token.raw ?? "")) throw new Error("MDX import is not supported");
        const inner = token.tokens ?? [];
        if (inner.length === 1 && inner[0].type === "image") {
          if (inner[0].title) throw new Error("image title is not supported");
          blocks.push({ type: "image", data: { file: { url: inner[0].href ?? "" }, caption: escapeHtml(inner[0].text ?? "") } });
          break;
        }
        const button = BUTTON_TAG.exec(inner[0]?.raw ?? "");
        if (button && inner.at(-1)?.raw === "</a>") {
          const text = decodeEntities(inlineToHtml(inner.slice(1, -1)));
          blocks.push({ type: "button", data: { text, link: decodeEntities(button[2]), ...(button[3] === undefined || button[1] !== "gitupcms-button" ? { class: decodeEntities(button[1]) } : {}), ...(button[3] === undefined ? {} : { style: decodeEntities(button[3]) }) } });
          break;
        }
        const text = tokenInlineToHtml(token);
        if (text) blocks.push({ type: "paragraph", data: { text } });
        break;
      }
      case "text": {
        if (/^\s*(?:import|export)\b/m.test(token.raw ?? "")) throw new Error("MDX import is not supported");
        const text = token.tokens?.length ? inlineToHtml(token.tokens) : escapeHtml(token.text ?? "");
        if (text) blocks.push({ type: "paragraph", data: { text } });
        break;
      }
      case "heading":
        blocks.push({
          type: "header",
          data: { text: tokenInlineToHtml(token), level: Math.min(6, Math.max(1, token.depth ?? 2)) },
        });
        break;
      case "list": {
        if (token.start && Number(token.start) !== 1) throw new Error("list start offset is not supported");
        const task = Boolean(token.items[0]?.task);
        if (task && token.ordered) throw new Error("ordered task lists are not supported");
        blocks.push({
          type: "list",
          data: {
            style: task ? "checklist" : token.ordered ? "ordered" : "unordered",
            meta: {},
            items: token.items.map((i: any) => listItemToEditor(i, task)),
          },
        });
        break;
      }
      case "blockquote": {
        if (!token.tokens?.length || token.tokens.some((t: any) => t.type !== "paragraph")) {
          throw new Error("unsupported blockquote content");
        }
        blocks.push({
          type: "quote",
          data: { text: token.tokens.map(tokenInlineToHtml).join("<br>"), caption: "", alignment: "left" },
        });
        break;
      }
      case "table": {
        if (token.align?.some(Boolean)) throw new Error("table alignment is not supported");
        const row = (cells: any[]) => cells.map((cell) => inlineToHtml(cell.tokens ?? [], true));
        const head = row(token.header);
        const withHeadings = head.some(Boolean);
        blocks.push({ type: "table", data: { withHeadings, content: [...(withHeadings ? [head] : []), ...token.rows.map(row)] } });
        break;
      }
      case "code":
        blocks.push({
          type: "code",
          data: { code: token.text ?? "", ...(token.lang ? { language: token.lang } : {}) },
        });
        break;
      default:
        throw new Error(`unsupported block token: ${token.type}`);
    }
  }
  return blocks;
};

const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower === "amp") return "&";
    if (lower === "lt") return "<";
    if (lower === "gt") return ">";
    if (lower === "quot") return '"';
    if (lower === "apos") return "'";
    if (lower === "nbsp") return " ";
    if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return match;
  });

const isSpace = (c: string) => c === "" || /\s/.test(c);

const escapeMd = (text: string) => {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const prev = text[i - 1] ?? "";
    const next = text[i + 1] ?? "";
    if (c === "\\") out += "\\\\";
    else if (c === "*") out += !isSpace(prev) || !isSpace(next) ? "\\*" : c;
    else if (c === "_") out += /[A-Za-z0-9]/.test(prev) && /[A-Za-z0-9]/.test(next) ? c : !isSpace(prev) || !isSpace(next) ? "\\_" : c;
    else if (c === "`") out += !isSpace(prev) || !isSpace(next) ? "\\`" : c;
    else if (c === "[" || c === "]") out += `\\${c}`;
    else if (c === "<" && /[A-Za-z/!?]/.test(next)) out += "\\<";
    else if (c === ">" && (i === 0 || text[i - 1] === "\n")) out += "\\>";
    else out += c;
  }
  return out;
};

const htmlToInlineMarkdown = (html: string, tailwind = false): string => {
  let out = "";
  let i = 0;
  const stack: { kind: "b" | "i" | "a" | "color"; marker: string }[] = [];
  const closeMarker = (kind: "b" | "i" | "a" | "color") => {
    for (let k = stack.length - 1; k >= 0; k--) {
      if (stack[k].kind === kind) {
        const [entry] = stack.splice(k, 1);
        return entry.marker;
      }
    }
    throw new Error(`unmatched closing tag: ${kind}`);
  };
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      out += escapeMd(decodeEntities(html.slice(i)));
      break;
    }
    if (lt > i) out += escapeMd(decodeEntities(html.slice(i, lt)));
    const gt = html.indexOf(">", lt);
    if (gt === -1) {
      out += escapeMd(decodeEntities(html.slice(lt)));
      break;
    }
    const raw = html.slice(lt, gt + 1);
    const match = /^<\s*(\/?)\s*([a-zA-Z0-9-]+)([\s\S]*?)\/?\s*>$/.exec(raw);
    if (!match) {
      out += escapeMd(raw);
      i = gt + 1;
      continue;
    }
    const closing = match[1] === "/";
    const tag = match[2].toLowerCase();
    const attrs = match[3] ?? "";
    if (!closing) {
      if (tag === "br") {
        out += "\n";
      } else if (tag === "b" || tag === "strong") {
        out += "**";
        stack.push({ kind: "b", marker: "**" });
      } else if (tag === "i" || tag === "em") {
        out += "*";
        stack.push({ kind: "i", marker: "*" });
      } else if (tag === "font" || tag === "span") {
        const color = new RegExp(`(?:^|[\\s;"'])color\\s*[:=]\\s*["']?(${COLOR})\\s*(?:[;"']|$)`).exec(decodeEntities(attrs))?.[1];
        if (color) out += colorTag(color, tailwind);
        stack.push({ kind: "color", marker: color ? "</span>" : "" });
      } else if (tag === "code") {
        const close = html.indexOf("</code>", gt + 1);
        if (close === -1) throw new Error("unclosed <code>");
        const code = decodeEntities(html.slice(gt + 1, close));
        out += code.includes("`") ? `\`\` ${code} \`\`` : `\`${code}\``;
        i = close + "</code>".length;
        continue;
      } else if (tag === "a") {
        const hrefMatch = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
        const href = decodeEntities(hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? "");
        out += "[";
        stack.push({ kind: "a", marker: `](${href})` });
      }
    } else if (tag === "b" || tag === "strong") {
      out += closeMarker("b");
    } else if (tag === "i" || tag === "em") {
      out += closeMarker("i");
    } else if (tag === "font" || tag === "span") {
      out += closeMarker("color");
    } else if (tag === "a") {
      out += closeMarker("a");
    }
    i = gt + 1;
  }
  if (stack.length) throw new Error("unclosed inline tag");
  return out;
};


const plainText = (html: string) => decodeEntities(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();

/** A URL inside ![](…): spaces and brackets would end it. */
const imageUrl = (url: string) => url.trim().replace(/[\s()<>]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);

type Inline = (html: string) => string;

const renderTable = (data: any, inline: Inline): string => {
  const rows: string[][] = (Array.isArray(data.content) ? data.content : []).map((row: string[]) =>
    row.map((cell) => inline(cell).trim().replace(/\|/g, "\\|").replace(/\n/g, "<br />")),
  );
  const width = Math.max(0, ...rows.map((row) => row.length));
  if (!width || !rows.some((row) => row.some(Boolean))) return "";
  // Markdown tables always have a heading row: without headings it is left empty.
  if (!data.withHeadings) rows.unshift([]);
  const line = (cells: string[]) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  return [line(rows[0]), line(Array(width).fill("---")), ...rows.slice(1).map(line)].join("\n");
};

const renderListItems = (items: any[], style: string, depth: number, inline: Inline): string[] => {
  const lines: string[] = [];
  let n = 1;
  for (const item of items ?? []) {
    // The empty item Editor.js leaves at the end of a list being typed.
    if (!inline(item.content ?? "").trim() && !item.items?.length) continue;
    const indent = "  ".repeat(depth);
    const marker = style === "ordered" ? `${n++}.` : style === "checklist" ? `- [${item.meta?.checked ? "x" : " "}]` : "-";
    lines.push(`${indent}${marker} ${inline(item.content ?? "")}`.trimEnd());
    if (item.items?.length) lines.push(...renderListItems(item.items, style, depth + 1, inline));
  }
  return lines;
};

/** Converts Editor.js blocks back to markdown. `tailwind`: colors and new buttons as Tailwind 4 classes. */
export const blocksToMarkdown = (blocks: OutputBlock[], { tailwind = false }: { tailwind?: boolean } = {}): string => {
  const inline: Inline = (html) => htmlToInlineMarkdown(html ?? "", tailwind);
  const parts: string[] = [];
  for (const block of blocks ?? []) {
    const data = block?.data ?? {};
    switch (block?.type) {
      case "paragraph": {
        const text = inline(data.text ?? "");
        if (text) parts.push(text);
        break;
      }
      case "header": {
        const level = Math.min(6, Math.max(1, Number(data.level) || 2));
        const text = inline(data.text ?? "");
        if (text) parts.push(`${"#".repeat(level)} ${text}`);
        break;
      }
      case "list": {
        const lines = renderListItems(data.items ?? [], data.style === "ordered" || data.style === "checklist" ? data.style : "unordered", 0, inline);
        if (lines.length) parts.push(lines.join("\n"));
        break;
      }
      case "quote": {
        const text = inline(data.text ?? "");
        const lines = text.split("\n").map((line) => `> ${line}`);
        if (data.caption) lines.push(`> — ${inline(data.caption)}`);
        if (lines.length) parts.push(lines.join("\n"));
        break;
      }
      case "image": {
        const url = imageUrl(String(data.file?.url ?? ""));
        if (url) parts.push(`![${plainText(data.caption ?? "").replace(/[\\[\]]/g, "\\$&")}](${url})`);
        break;
      }
      case "table": {
        const table = renderTable(data, inline);
        if (table) parts.push(table);
        break;
      }
      case "button": {
        const link = buttonLink(String(data.link ?? ""));
        const text = String(data.text ?? "").replace(/\s+/g, " ").trim();
        const look = data.class || data.style ? data : tailwind ? { class: BUTTON_CLASS } : { style: BUTTON_STYLE };
        if (link && text) parts.push(`<a class="${escapeAttr(look.class || "gitupcms-button")}" href="${escapeAttr(link)}"${look.style ? ` style="${escapeAttr(look.style)}"` : ""}>${inline(escapeHtml(text))}</a>`);
        break;
      }
      case "code": {
        const language = typeof data.language === "string" ? data.language : "";
        const code = String(data.code ?? "");
        parts.push(`\`\`\`${language}\n${code}\n\`\`\``);
        break;
      }
      default:
        throw new Error(`unsupported block type: ${block?.type}`);
    }
  }
  return parts.join("\n\n");
};

/** Keeps the original body's blank lines at the start and its trailing whitespace (e.g. final newline) on the new body. */
export const preserveOuterWhitespace = (next: string, original: string) =>
  (original.trim() ? /^(?:[ \t]*\r?\n)*/.exec(original)![0] : "") + next.replace(/^(?:[ \t]*\r?\n)+|\s+$/g, "") + /\s*$/.exec(original)![0];

/** Table rows compare by cell: column padding and the dash count don't matter. */
const normalizeRow = (line: string) => {
  if (!/(?<!\\)\|/.test(line)) return line;
  const cells = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/);
  return cells.map((cell) => cell.trim().replace(/^-+$/, "-")).join("|");
};

const normalize = (markdown: string) =>
  markdown
    .replace(/\r\n/g, "\n")
    // The same color as a class or as a style.
    .replace(new RegExp(COLOR_CLASS, "g"), (tag, hex, name) => {
      const color = classColor([tag, hex, name]);
      return color ? colorTag(color, false) : tag;
    })
    .replace(/^.*\|.*$/gm, normalizeRow)
    .replace(/\b__(\S(?:.*?\S)?)__\b/g, "**$1**")
    .replace(/\b_((?:\S(?:.*?\S)?))_\b/g, "*$1*")
    .replace(/^(\s*)[*+] /gm, "$1- ")
    .replace(/[ \t]+$/gm, "")
    // Empty list items are dropped on save (see renderListItems).
    .replace(/^[ \t]*(?:-|\d+\.)(?: \[ \])?(?:\n|$)/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\\([\\`*_\[\]])/g, "$1")
    .trim();

/** True when opening and saving the body in the visual editor would keep it as is. */
export const canEditVisually = (markdown: string) => {
  try {
    return normalize(blocksToMarkdown(markdownToBlocks(markdown))) === normalize(markdown);
  } catch {
    return false;
  }
};
