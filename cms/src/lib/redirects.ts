/**
 * Astro's `redirects` in astro.config (https://docs.astro.build/en/guides/routing/#configured-redirects):
 * `"/old": "/new"` (301) or `"/old": { status: 302, destination: "/new" }`, with [param] / [...rest] patterns.
 */
import { astroConfigObject, objectRanges, quote, setProperty } from "./configedit.ts";

export type Redirect = { from: string; to: string; status: number };

/** The statuses Astro accepts for a redirect. 301/308 pass link equity; 302/303/307 are temporary. */
export const STATUSES = [301, 302, 303, 307, 308];

const stringOf = (text: string) => text.trim().match(/^["'`]([^"'`]*)["'`]$/)?.[1];

/** Reads literal redirects; `editable: false` when `redirects` is not an object literal (e.g. imported). */
export const readRedirects = (src: string): { redirects: Redirect[]; editable: boolean } => {
  const open = astroConfigObject(src);
  if (open < 0) return { redirects: [], editable: false };
  const entry = objectRanges(src, open).find((e) => e.key === "redirects");
  if (!entry) return { redirects: [], editable: true };
  const value = src.slice(entry.valueStart, entry.end).trim();
  if (!value.startsWith("{")) return { redirects: [], editable: false };
  const redirects: Redirect[] = [];
  for (const e of objectRanges(src, src.indexOf("{", entry.valueStart))) {
    const text = src.slice(e.valueStart, e.end).trim();
    const plain = stringOf(text);
    if (plain !== undefined) redirects.push({ from: e.key, to: plain, status: 301 });
    else if (text.startsWith("{")) {
      const inner = objectRanges(src, src.indexOf("{", e.valueStart));
      const to = stringOf(src.slice(inner.find((i) => i.key === "destination")?.valueStart ?? 0, inner.find((i) => i.key === "destination")?.end ?? 0));
      const status = Number(src.slice(inner.find((i) => i.key === "status")?.valueStart ?? 0, inner.find((i) => i.key === "status")?.end ?? 0).trim() || 301);
      if (to === undefined) return { redirects: [], editable: false };
      redirects.push({ from: e.key, to, status });
    } else return { redirects: [], editable: false };
  }
  return { redirects, editable: true };
};

const params = (path: string) => (path.match(/\[(?:\.\.\.)?[^\]]+\]/g) ?? []).map((p) => p.replace(/^\[(\.\.\.)?|\]$/g, ""));

/**
 * Checks and tidies redirects for search engines: no duplicates or loops, and chains (A → B → C)
 * pointed straight at their final page, so crawlers follow one hop. Throws a readable message.
 */
export const checkRedirects = (list: Redirect[]): Redirect[] => {
  const out = list.map((r) => ({ from: r.from.trim(), to: r.to.trim(), status: Number(r.status) || 301 }));
  const seen = new Set<string>();
  for (const r of out) {
    if (!/^\/[^\s"'`\\]*$/.test(r.from)) throw new Error(`"${r.from}": the source must be a path starting with /.`);
    if (!/^(\/|https?:\/\/)[^\s"'`\\]*$/.test(r.to)) throw new Error(`"${r.to}": the destination must be a path starting with / or an https:// URL.`);
    if (!STATUSES.includes(r.status)) throw new Error(`${r.status} is not a redirect status Astro supports (${STATUSES.join(", ")}).`);
    const key = r.from.replace(/(.)\/$/, "$1");
    if (seen.has(key)) throw new Error(`"${r.from}" is redirected twice.`);
    seen.add(key);
    const missing = params(r.to).filter((p) => !params(r.from).includes(p));
    if (missing.length) throw new Error(`"${r.to}" uses [${missing.join("], [")}], which "${r.from}" does not have.`);
  }
  const norm = (p: string) => p.replace(/(.)\/$/, "$1");
  for (const r of out) {
    if (norm(r.from) === norm(r.to)) throw new Error(`"${r.from}" redirects to itself.`);
    const visited = new Set([norm(r.from)]);
    let next = out.find((x) => norm(x.from) === norm(r.to));
    while (next) {
      if (visited.has(norm(next.from))) throw new Error(`"${r.from}" redirects in a loop.`);
      visited.add(norm(next.from));
      r.to = next.to;
      next = out.find((x) => norm(x.from) === norm(r.to));
    }
  }
  return out;
};

/** Writes the list as astro.config's `redirects` (removed when empty). Other options stay. */
export const editRedirects = (src: string, list: Redirect[]) => {
  const open = astroConfigObject(src);
  if (open < 0) throw new Error("Could not find defineConfig({ ... }) in astro.config.");
  if (!list.length) return setProperty(src, open, "redirects", undefined);
  const q = (s: string) => quote(src, s);
  const items = list.map((r) => `    ${q(r.from)}: ${r.status === 301 ? q(r.to) : `{ status: ${r.status}, destination: ${q(r.to)} }`},`);
  return setProperty(src, open, "redirects", `{\n${items.join("\n")}\n  }`);
};
