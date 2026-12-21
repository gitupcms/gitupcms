/** Pure logic of the edit bar: token payload decoding, remaining time and pending changes. */

import { preserveOuterWhitespace } from "../lib/editorjs.ts";

export type EditPayload = { u: string; o: string; r: string; b: string; origin: string; exp: number };

export type PendingFile = { path: string; sha: string | null; content: string };
/** An uploaded image that is committed with the text using it. `url`: how the Markdown names it; `preview`: a small copy. */
export type PendingImage = { path: string; blob: string; url: string; preview: string };
export type PendingEdit = { page: string; from: string; to: string; source?: string };
export type Pending = { files: PendingFile[]; edits: PendingEdit[]; images: PendingImage[] };

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Decodes the unsigned payload of an edit token. The server verifies the signature; this is only for the bar's UI. */
export const decodePayload = (token: string | null | undefined): EditPayload | null => {
  if (typeof token !== "string" || !token) return null;
  const value = token.split(".")[0] || "";
  if (!value) return null;
  try {
    const b64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
    const payload = JSON.parse(atob(b64));
    if (!payload || typeof payload !== "object") return null;
    for (const key of ["u", "o", "r", "b", "origin"] as const) if (typeof payload[key] !== "string" || !payload[key]) return null;
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) return null;
    return { u: payload.u, o: payload.o, r: payload.r, b: payload.b, origin: payload.origin, exp: payload.exp };
  } catch {
    return null;
  }
};

/** Whole minutes left until the token's `exp` (seconds), rounded up; 0 once expired. */
export const remainingMinutes = (exp: number, now = Date.now()) => {
  const ms = exp * 1000 - now;
  return ms <= 0 ? 0 : Math.ceil(ms / 60_000);
};

export const pendingKey = (o: string, r: string, b: string) => `gitupcms-edit-pending:${o}/${r}/${b}`;

export const emptyPending = (): Pending => ({ files: [], edits: [], images: [] });

export const normalizePending = (raw: unknown): Pending => {
  const value = raw && typeof raw === "object" ? (raw as any) : {};
  const files = Array.isArray(value.files)
    ? value.files
        .filter((f: any) => f && typeof f === "object" && typeof f.path === "string" && typeof f.content === "string")
        .map((f: any) => ({ path: f.path, sha: typeof f.sha === "string" ? f.sha : null, content: f.content }))
    : [];
  const edits = Array.isArray(value.edits)
    ? value.edits
        .filter((e: any) => e && typeof e === "object" && typeof e.page === "string" && typeof e.from === "string" && typeof e.to === "string")
        .map((e: any) => (typeof e.source === "string" ? { page: e.page, from: e.from, to: e.to, source: e.source } : { page: e.page, from: e.from, to: e.to }))
    : [];
  const images = Array.isArray(value.images)
    ? value.images
        .filter((i: any) => i && typeof i === "object" && ["path", "blob", "url", "preview"].every((key) => typeof i[key] === "string"))
        .map((i: any) => ({ path: i.path, blob: i.blob, url: i.url, preview: i.preview }))
    : [];
  return { files, edits, images };
};

export const addPendingEdit = (pending: Pending, edit: PendingEdit): Pending => ({
  ...pending,
  edits: [...pending.edits, { page: str(edit.page), from: str(edit.from), to: str(edit.to), ...(typeof edit.source === "string" ? { source: edit.source } : {}) }],
});

export const setPendingFile = (pending: Pending, file: PendingFile): Pending => {
  const next = { path: str(file.path), sha: typeof file.sha === "string" ? file.sha : null, content: str(file.content) };
  const found = pending.files.some((f) => f.path === next.path);
  return { ...pending, files: found ? pending.files.map((f) => (f.path === next.path ? next : f)) : [...pending.files, next] };
};

export const addPendingImage = (pending: Pending, image: PendingImage): Pending => ({ ...pending, images: [...pending.images.filter((i) => i.path !== image.path), image] });

/** The staged images some pending text still uses; one that was removed again is not committed. */
export const usedImages = (pending: Pending) => pending.images.filter((i) => pending.files.some((f) => f.content.includes(`](${i.url})`)));

export const pendingCount = (pending: Pending) => pending.files.length + pending.edits.length;

/** Splits a markdown file's frontmatter block from its body, keeping every byte (CRLF included). */
export const splitFrontmatter = (content: string): { head: string | null; body: string } => {
  const match = /^(---\r?\n(?:[\s\S]*?\r?\n)?---(?:\r?\n|$))/.exec(content);
  if (!match) return { head: null, body: content };
  return { head: match[1], body: content.slice(match[1].length) };
};

export const joinFrontmatter = (head: string | null, body: string) => (head ?? "") + body;

export const normalizeText = (text: string) =>
  text
    .replace(/[\u2018\u2019\u201a\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e\u2033]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decodeText = (text: string) => {
  if (typeof document !== "undefined") {
    const el = document.createElement("textarea");
    el.innerHTML = text;
    return el.value;
  }
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower in NAMED_ENTITIES) return NAMED_ENTITIES[lower];
    if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return match;
  });
};
const htmlText = (html: string) => decodeText(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, ""));

/** Plain text of a block's rendered HTML, tags stripped and entities decoded. */
export type TextBlock = { type?: string; data?: any };
export const blockTexts = (blocks: readonly TextBlock[]): string[] => {
  const out: string[] = [];
  const add = (html: unknown) => {
    if (typeof html !== "string") return;
    const text = normalizeText(htmlText(html));
    if (text) out.push(text);
  };
  const addItems = (items: unknown) => {
    for (const item of Array.isArray(items) ? items : []) {
      const value = item && typeof item === "object" ? (item as any) : {};
      add(value.content);
      addItems(value.items);
    }
  };
  for (const block of blocks ?? []) {
    const data = block?.data ?? {};
    if (block?.type === "paragraph" || block?.type === "header" || block?.type === "quote") add(data.text);
    else if (block?.type === "list") addItems(data.items);
    else if (block?.type === "table") for (const row of data.content ?? []) for (const cell of row) add(cell);
    else if (block?.type === "button") out.push(normalizeText(String(data.text ?? "")));
  }
  return out;
};

/** Smallest common ancestor of `nodes`, walking only `.parentElement` (so plain test objects work too). */
export const commonAncestor = <T extends { parentElement: T | null }>(nodes: readonly (T | null | undefined)[]): T | null => {
  const list = nodes.filter((node): node is T => !!node);
  if (!list.length) return null;
  const contains = (node: T, ancestor: T) => {
    for (let cur: T | null = node; cur; cur = cur.parentElement) if (cur === ancestor) return true;
    return false;
  };
  for (let cur: T | null = list[0]; cur; cur = cur.parentElement) {
    if (list.every((node) => contains(node, cur!))) return cur;
  }
  return null;
};

/** Decides whether a located DOM container is the blog body rather than a page wrapper or a single paragraph. */
export const acceptContainer = (input: {
  matched: number;
  blocks: number;
  containerTextLength: number;
  bodyTextLength: number;
  tag: string;
  hasH1: boolean;
}): boolean => {
  const { matched, blocks, containerTextLength, bodyTextLength, tag, hasH1 } = input;
  if (blocks < 1) return false;
  if (matched < Math.min(3, blocks)) return false;
  if (matched * 2 < blocks) return false;
  if (["html", "body", "main"].includes(tag.toLowerCase())) return false;
  if (hasH1) return false;
  return containerTextLength <= 1.6 * bodyTextLength;
};

/** Adds an inline edit, replacing an earlier edit of the same element (same page, original text and source). */
export const upsertPendingEdit = (pending: Pending, edit: PendingEdit): Pending => {
  const next: PendingEdit = {
    page: str(edit.page),
    from: str(edit.from),
    to: str(edit.to),
    ...(typeof edit.source === "string" ? { source: edit.source } : {}),
  };
  const same = (e: PendingEdit) => e.page === next.page && e.from === next.from && (e.source ?? "") === (next.source ?? "");
  if (next.from === next.to) return { ...pending, edits: pending.edits.filter((e) => !same(e)) };
  const found = pending.edits.some(same);
  return { ...pending, edits: found ? pending.edits.map((e) => (same(e) ? next : e)) : [...pending.edits, next] };
};

export const removePendingFile = (pending: Pending, path: string): Pending => ({
  ...pending,
  files: pending.files.filter((f) => f.path !== path),
});

/** True for a rendered element that holds only its own text (and <br>), the unit inline editing changes. */
const SKIP_EDIT_TAGS = new Set(["script", "style", "noscript", "template", "svg", "canvas", "iframe", "textarea", "input", "select", "option", "code", "pre"]);
export const isEditableLeaf = (tag: string, childKinds: readonly string[]) => {
  if (SKIP_EDIT_TAGS.has(tag.toLowerCase())) return false;
  return childKinds.length > 0 && childKinds.every((kind) => kind === "text" || kind === "br");
};

/** Keeps a pending file in sync with the body editor: unchanged original means no file change; other changes are stored. */
export const syncPendingBody = (
  pending: Pending,
  file: { path: string; sha: string | null; head: string | null; body: string; originalBody: string | null },
): Pending => {
  const body = file.originalBody === null ? file.body : preserveOuterWhitespace(file.body, file.originalBody);
  if (file.originalBody !== null && body === file.originalBody) return removePendingFile(pending, file.path);
  return setPendingFile(pending, { path: file.path, sha: file.sha, content: joinFrontmatter(file.head, body) });
};
