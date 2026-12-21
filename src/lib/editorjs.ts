/**
 * Markdown <-> Editor.js blocks conversion. DOM-free so it also runs in node
 * tests and the public site bundle.
 */

import { marked } from "marked";

export type OutputBlock = { type: string; data: Record<string, any> };

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const escapeAttr = (text: string) => escapeHtml(text).replace(/"/g, "&quot;");

const inlineToHtml = (tokens: any[]): string => {
  let out = "";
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
      default:
        throw new Error(`unsupported inline token: ${token.type}`);
    }
  }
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

const htmlToInlineMarkdown = (html: string): string => {
  let out = "";
  let i = 0;
  const stack: { kind: "b" | "i" | "a"; marker: string }[] = [];
  const closeMarker = (kind: "b" | "i" | "a") => {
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
    } else if (tag === "a") {
      out += closeMarker("a");
    }
    i = gt + 1;
  }
  if (stack.length) throw new Error("unclosed inline tag");
  return out;
};

const inline = (html: string) => htmlToInlineMarkdown(html ?? "");

const renderListItems = (items: any[], style: string, depth: number): string[] => {
  const lines: string[] = [];
  let n = 1;
  for (const item of items ?? []) {
    const indent = "  ".repeat(depth);
    const marker = style === "ordered" ? `${n++}.` : style === "checklist" ? `- [${item.meta?.checked ? "x" : " "}]` : "-";
    lines.push(`${indent}${marker} ${inline(item.content ?? "")}`.trimEnd());
    if (item.items?.length) lines.push(...renderListItems(item.items, style, depth + 1));
  }
  return lines;
};

/** Converts Editor.js blocks back to markdown. */
export const blocksToMarkdown = (blocks: OutputBlock[]): string => {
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
        const lines = renderListItems(data.items ?? [], data.style === "ordered" || data.style === "checklist" ? data.style : "unordered", 0);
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

/** Keeps the original body's trailing whitespace sequence (e.g. final newline) on the new body. */
export const preserveTrailingWhitespace = (next: string, original: string) =>
  next.replace(/\s*$/, "") + (/\s*$/.exec(original)?.[0] ?? "");

const normalize = (markdown: string) =>
  markdown
    .replace(/\r\n/g, "\n")
    .replace(/\b__(\S(?:.*?\S)?)__\b/g, "**$1**")
    .replace(/\b_((?:\S(?:.*?\S)?))_\b/g, "*$1*")
    .replace(/^(\s*)[*+] /gm, "$1- ")
    .replace(/[ \t]+$/gm, "")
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
