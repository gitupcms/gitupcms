/**
 * Astro's `redirects` in astro.config (https://docs.astro.build/en/guides/routing/#configured-redirects):
 * `"/old": "/new"` (301) or `"/old": { status: 302, destination: "/new" }`, with [param] / [...rest] patterns.
 */
import { astroConfigObject, objectRanges, quote, setProperty } from "./configedit.ts";
import en from "./i18n/en.ts";

export type Redirect = { from: string; to: string; status: number };

type ErrKey = "redirects.err.source" | "redirects.err.destination" | "redirects.err.status" | "redirects.err.twice" | "redirects.err.params" | "redirects.err.route" | "redirects.err.self" | "redirects.err.loop";

/** A validation message: its English text for logs and tests, plus the key and values so the API can answer in the user's language. */
export class RedirectError extends Error {
  key: ErrKey;
  vars: Record<string, string | number>;
  constructor(key: ErrKey, vars: Record<string, string | number>) {
    super(en[key].replace(/\{(\w+)\}/g, (_, n) => String(vars[n])));
    this.key = key;
    this.vars = vars;
  }
}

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

/** Routes of the pages in a repo's file list (`src/pages/blog/[slug].astro` → `/blog/[slug]`); Astro matches dynamic redirect destinations against these. */
export const pageRoutes = (files: string[]): string[] =>
  files
    .filter((f) => /^src\/pages\/.+\.(astro|md|mdx|html|ts|js)$/.test(f) && !f.split("/").some((part) => part.startsWith("_")))
    .map((f) => `/${f.slice("src/pages/".length).replace(/\.(astro|md|mdx|html|ts|js)$/, "").replace(/(^|\/)index$/, "")}`);

const params = (path: string) => (path.match(/\[(?:\.\.\.)?[^\]]+\]/g) ?? []).map((p) => p.replace(/^\[(\.\.\.)?|\]$/g, ""));

/**
 * Checks and tidies redirects for search engines: no duplicates or loops, and chains (A → B → C)
 * pointed straight at their final page, so crawlers follow one hop. Throws a readable message.
 */
export const checkRedirects = (list: Redirect[], routes?: string[]): Redirect[] => {
  const out = list.map((r) => ({ from: r.from.trim(), to: r.to.trim(), status: Number(r.status) || 301 }));
  const seen = new Set<string>();
  for (const r of out) {
    if (!/^\/[^\s"'`\\]*$/.test(r.from)) throw new RedirectError("redirects.err.source", { from: r.from });
    if (!/^(\/|https?:\/\/)[^\s"'`\\]*$/.test(r.to)) throw new RedirectError("redirects.err.destination", { to: r.to });
    if (!STATUSES.includes(r.status)) throw new RedirectError("redirects.err.status", { status: r.status, list: STATUSES.join(", ") });
    const key = r.from.replace(/(.)\/$/, "$1");
    if (seen.has(key)) throw new RedirectError("redirects.err.twice", { from: r.from });
    seen.add(key);
    const missing = params(r.to).filter((p) => !params(r.from).includes(p));
    // Astro's static build fails on `/old/[slug]` → a destination that is not a page of the site, so refuse it before it is committed.
    if (routes && params(r.from).length && r.to.startsWith("/") && !routes.includes(r.to.replace(/(.)\/$/, "$1"))) throw new RedirectError("redirects.err.route", { to: r.to });
    if (missing.length) throw new RedirectError("redirects.err.params", { to: r.to, missing: missing.join("], ["), from: r.from });
  }
  const norm = (p: string) => p.replace(/(.)\/$/, "$1");
  for (const r of out) {
    if (norm(r.from) === norm(r.to)) throw new RedirectError("redirects.err.self", { from: r.from });
    const visited = new Set([norm(r.from)]);
    let next = out.find((x) => norm(x.from) === norm(r.to));
    while (next) {
      if (visited.has(norm(next.from))) throw new RedirectError("redirects.err.loop", { from: r.from });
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
