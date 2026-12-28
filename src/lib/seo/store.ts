/**
 * Gitupcms Marketing's own data in the CMS database: the last site check, and every change (proposed by the AI, made by a
 * person, applied, rejected or undone) — the Approvals queue and the Change log are views of the same table.
 * The SEO values themselves live in git (page settings, frontmatter, public/robots.txt, public/llms.txt).
 */
import { db } from "../db.ts";
import { decrypt, encrypt } from "../integrations.ts";
import type { Finding, Inputs } from "./checks.ts";

db.exec(`CREATE TABLE IF NOT EXISTS seo_run (
  owner TEXT NOT NULL, repo TEXT NOT NULL,
  at INTEGER NOT NULL, base TEXT NOT NULL, score INTEGER NOT NULL,
  facts TEXT NOT NULL, findings TEXT NOT NULL,
  PRIMARY KEY (owner, repo)
)`);
db.exec(`CREATE TABLE IF NOT EXISTS seo_change (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL, repo TEXT NOT NULL,
  created INTEGER NOT NULL,
  source TEXT NOT NULL,           -- ai | you
  kind TEXT NOT NULL,             -- see Kind
  url TEXT,                       -- the page, for page fields
  before TEXT, after TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL,           -- proposed | applied | rejected | undone | failed
  decided INTEGER, by TEXT, reason TEXT,
  undo TEXT,                      -- JSON [{ path, before, after }] of the commit that applied it
  commit_message TEXT
)`);
// Added after the first version: the check's link statuses and site files, and a change's image or redirect source.
for (const sql of ["ALTER TABLE seo_run ADD COLUMN extra TEXT", "ALTER TABLE seo_change ADD COLUMN target TEXT"])
  try {
    db.exec(sql);
  } catch {}
db.exec(`CREATE TABLE IF NOT EXISTS seo_history (owner TEXT NOT NULL, repo TEXT NOT NULL, at INTEGER NOT NULL, score INTEGER NOT NULL, issues INTEGER NOT NULL)`);
db.exec(`CREATE TABLE IF NOT EXISTS seo_keyword (owner TEXT NOT NULL, repo TEXT NOT NULL, url TEXT NOT NULL, keyword TEXT NOT NULL, PRIMARY KEY (owner, repo, url))`);
db.exec("CREATE INDEX IF NOT EXISTS seo_change_site ON seo_change (owner, repo, status, created)");
db.exec(`CREATE TABLE IF NOT EXISTS seo_setting (
  owner TEXT NOT NULL, repo TEXT NOT NULL, value TEXT NOT NULL,
  PRIMARY KEY (owner, repo)
)`);

export type Run = Omit<Inputs, "keywords"> & { at: number; base: string; score: number; findings: Finding[] };
export type Kind = "title" | "description" | "ogImage" | "schema" | "alt" | "robots" | "llms" | "sitemap" | "redirect" | "keyword" | "skill";
export type Change = {
  id: number;
  created: number;
  source: "ai" | "you";
  kind: Kind;
  url: string | null;
  /** The image (alt) or the old address (redirect) the change is about. */
  target: string | null;
  before: string | null;
  after: string;
  note: string | null;
  status: "proposed" | "applied" | "rejected" | "undone" | "failed";
  decided: number | null;
  by: string | null;
  reason: string | null;
  undo: { path: string; before: string | null; after: string | null }[] | null;
};
/** "ask": AI changes wait in Approvals; "auto": they are applied (and can be undone from the Change log). */
export type SeoSettings = { approval: "ask" | "auto"; brief: string; schedule: "off" | "daily" | "weekly" };
export const DEFAULT_SETTINGS: SeoSettings = { approval: "ask", brief: "", schedule: "weekly" };

const getRun = db.prepare("SELECT * FROM seo_run WHERE owner = ? AND repo = ?");
const putRun = db.prepare("INSERT OR REPLACE INTO seo_run (owner, repo, at, base, score, facts, findings, extra) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
const putHistory = db.prepare("INSERT INTO seo_history (owner, repo, at, score, issues) VALUES (?, ?, ?, ?, ?)");
const getHistory = db.prepare("SELECT at, score, issues FROM seo_history WHERE owner = ? AND repo = ? ORDER BY at DESC LIMIT 20");
export const lastRun = (owner: string, repo: string): Run | null => {
  const r = getRun.get(owner, repo) as any;
  const extra = r?.extra ? JSON.parse(r.extra) : { links: {}, files: { robots: true, sitemap: true, llms: true } };
  return r ? { at: r.at, base: r.base, score: r.score, facts: JSON.parse(r.facts), findings: JSON.parse(r.findings), ...extra } : null;
};
/** `checked`: a new check (kept in the score history), not findings updated after a fix. */
export const saveRun = (owner: string, repo: string, run: Run, checked = true) => {
  putRun.run(owner, repo, run.at, run.base, run.score, JSON.stringify(run.facts), JSON.stringify(run.findings), JSON.stringify({ links: run.links, files: run.files }));
  if (checked) putHistory.run(owner, repo, run.at, run.score, run.findings.length);
};
export const history = (owner: string, repo: string) => getHistory.all(owner, repo) as { at: number; score: number; issues: number }[];
/** Sites whose scheduled check is due: the last one is older than their schedule. */
export const dueRuns = () =>
  (db.prepare("SELECT r.owner, r.repo, r.at, r.base, s.value FROM seo_run r LEFT JOIN seo_setting s USING (owner, repo) JOIN site_plugin p ON p.owner = r.owner AND p.repo = r.repo AND p.plugin = 'seo'").all() as any[])
    .map((r) => ({ owner: r.owner as string, repo: r.repo as string, base: r.base as string, at: r.at as number, schedule: ({ ...DEFAULT_SETTINGS, ...(r.value ? JSON.parse(r.value) : {}) } as SeoSettings).schedule }))
    .filter((r) => r.schedule !== "off" && Date.now() - r.at > (r.schedule === "daily" ? 1 : 7) * 86_400_000);

const getKeywords = db.prepare("SELECT url, keyword FROM seo_keyword WHERE owner = ? AND repo = ?");
const putKeyword = db.prepare("INSERT OR REPLACE INTO seo_keyword (owner, repo, url, keyword) VALUES (?, ?, ?, ?)");
const dropKeyword = db.prepare("DELETE FROM seo_keyword WHERE owner = ? AND repo = ? AND url = ?");
export const keywords = (owner: string, repo: string): Record<string, string> => Object.fromEntries((getKeywords.all(owner, repo) as { url: string; keyword: string }[]).map((k) => [k.url, k.keyword]));
export const setKeyword = (owner: string, repo: string, url: string, keyword: string) => (keyword.trim() ? putKeyword.run(owner, repo, url, keyword.trim().slice(0, 100)) : dropKeyword.run(owner, repo, url));

const row = (r: any): Change => ({ ...r, undo: r.undo ? JSON.parse(r.undo) : null });
const insert = db.prepare("INSERT INTO seo_change (owner, repo, created, source, kind, url, target, before, after, note, status, by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
export const addChange = (owner: string, repo: string, c: Pick<Change, "source" | "kind" | "url" | "target" | "before" | "after" | "note"> & { by: string | null }) =>
  Number(insert.run(owner, repo, Date.now(), c.source, c.kind, c.url, c.target, c.before, c.after, c.note, "proposed", c.by).lastInsertRowid);

const byId = db.prepare("SELECT * FROM seo_change WHERE owner = ? AND repo = ? AND id = ?");
export const change = (owner: string, repo: string, id: number) => {
  const r = byId.get(owner, repo, id);
  return r ? row(r) : null;
};
const list = db.prepare("SELECT * FROM seo_change WHERE owner = ? AND repo = ? AND (? = '' OR status = ?) ORDER BY id DESC LIMIT ?");
export const changes = (owner: string, repo: string, status = "", limit = 200) => (list.all(owner, repo, status, status, limit) as any[]).map(row);
const pendingCount = db.prepare("SELECT COUNT(*) n FROM seo_change WHERE owner = ? AND repo = ? AND status = 'proposed'");
export const proposedCount = (owner: string, repo: string) => (pendingCount.get(owner, repo) as { n: number }).n;
// A newer proposal for the same field replaces the older one, so the queue never asks twice.
const dropOlder = db.prepare("UPDATE seo_change SET status = 'rejected', reason = 'Replaced by a newer proposal', decided = ? WHERE owner = ? AND repo = ? AND status = 'proposed' AND kind = ? AND IFNULL(url, '') = IFNULL(?, '') AND IFNULL(target, '') = IFNULL(?, '') AND id != ?");
export const replaceOlder = (owner: string, repo: string, id: number, kind: Kind, url: string | null, target: string | null) => dropOlder.run(Date.now(), owner, repo, kind, url, target, id);

const decide = db.prepare("UPDATE seo_change SET status = ?, decided = ?, by = COALESCE(?, by), reason = ?, undo = COALESCE(?, undo), before = COALESCE(?, before), after = COALESCE(?, after), commit_message = COALESCE(?, commit_message) WHERE owner = ? AND repo = ? AND id = ?");
export const setStatus = (owner: string, repo: string, id: number, status: Change["status"], extra: { by?: string | null; reason?: string | null; undo?: Change["undo"]; before?: string; after?: string; message?: string } = {}) =>
  decide.run(status, Date.now(), extra.by ?? null, extra.reason ?? null, extra.undo ? JSON.stringify(extra.undo) : null, extra.before ?? null, extra.after ?? null, extra.message ?? null, owner, repo, id);

db.exec(`CREATE TABLE IF NOT EXISTS seo_pagespeed_key (
  owner TEXT NOT NULL, repo TEXT NOT NULL, value TEXT NOT NULL,
  PRIMARY KEY (owner, repo)
)`);
const getPsKey = db.prepare("SELECT value FROM seo_pagespeed_key WHERE owner = ? AND repo = ?");
const anyPsKey = db.prepare("SELECT value FROM seo_pagespeed_key WHERE owner = ? ORDER BY rowid DESC LIMIT 1");
const putPsKey = db.prepare("INSERT OR REPLACE INTO seo_pagespeed_key (owner, repo, value) VALUES (?, ?, ?)");
const dropPsKey = db.prepare("DELETE FROM seo_pagespeed_key WHERE owner = ? AND repo = ?");
/**
 * The user's own PageSpeed API key, encrypted with the CMS secret (see integrations.ts); null when they haven't set one.
 * A site without its own uses the last one saved for a site of the same account.
 */
export const pagespeedKey = (owner: string, repo: string): string | null => {
  const r = (getPsKey.get(owner, repo) ?? anyPsKey.get(owner)) as { value: string } | undefined;
  return r ? decrypt(r.value) : null;
};
/** The site has a key of its own, not one from another site of the account. */
export const ownsPagespeedKey = (owner: string, repo: string) => !!getPsKey.get(owner, repo);
export const savePagespeedKey = (owner: string, repo: string, key: string) => (key.trim() ? putPsKey.run(owner, repo, encrypt(key.trim())) : dropPsKey.run(owner, repo));

db.exec(`CREATE TABLE IF NOT EXISTS seo_pagespeed_last (
  owner TEXT NOT NULL, repo TEXT NOT NULL, strategy TEXT NOT NULL,
  url TEXT NOT NULL, json TEXT NOT NULL, at INTEGER NOT NULL,
  PRIMARY KEY (owner, repo, strategy)
)`);
const getPsLast = db.prepare("SELECT strategy, url, json, at FROM seo_pagespeed_last WHERE owner = ? AND repo = ?");
const putPsLast = db.prepare("INSERT OR REPLACE INTO seo_pagespeed_last (owner, repo, strategy, url, json, at) VALUES (?, ?, ?, ?, ?, ?)");
export type PsLast = { url: string; at: number; json: string };
/** The last successful PageSpeed scan per strategy, kept in the CMS database so the panel shows it at once. */
export const lastPageSpeed = (owner: string, repo: string): { mobile: PsLast | null; desktop: PsLast | null } => {
  const out: { mobile: PsLast | null; desktop: PsLast | null } = { mobile: null, desktop: null };
  for (const r of getPsLast.all(owner, repo) as (PsLast & { strategy: string })[]) {
    if (r.strategy === "mobile" || r.strategy === "desktop") out[r.strategy] = { url: r.url, at: r.at, json: r.json };
  }
  return out;
};
export const savePageSpeed = (owner: string, repo: string, strategy: string, url: string, json: string, at = Date.now()) =>
  putPsLast.run(owner, repo, strategy, url, json, at);

const getSetting = db.prepare("SELECT value FROM seo_setting WHERE owner = ? AND repo = ?");
const putSetting = db.prepare("INSERT OR REPLACE INTO seo_setting (owner, repo, value) VALUES (?, ?, ?)");
export const seoSettings = (owner: string, repo: string): SeoSettings => {
  const r = getSetting.get(owner, repo) as { value: string } | undefined;
  return { ...DEFAULT_SETTINGS, ...(r ? JSON.parse(r.value) : {}) };
};
export const saveSeoSettings = (owner: string, repo: string, input: any): SeoSettings => {
  const s: SeoSettings = { approval: input?.approval === "auto" ? "auto" : "ask", brief: String(input?.brief ?? "").slice(0, 2000), schedule: ["off", "daily", "weekly"].includes(input?.schedule) ? input.schedule : "weekly" };
  putSetting.run(owner, repo, JSON.stringify(s));
  return s;
};
