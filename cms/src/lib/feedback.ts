/**
 * Feedback pins: a client (any member, viewers too) points at an element of the site's preview and says what to
 * change. The agency hands the open ones to its coding agent with a copied prompt, or fixes them itself; the
 * screen then checks each pin against the preview (has the element's text changed?).
 */
import { db } from "./db.ts";

db.exec(`CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL, repo TEXT NOT NULL,
  path TEXT NOT NULL,              -- page path on the site
  selector TEXT NOT NULL,          -- CSS path of the element, from body
  snippet TEXT NOT NULL,           -- the element's text (or image address) when pinned
  html TEXT NOT NULL,              -- its opening tag, for the prompt
  note TEXT NOT NULL,
  author TEXT NOT NULL, role TEXT NOT NULL,
  status TEXT NOT NULL,            -- open | done
  created INTEGER NOT NULL, done_at INTEGER, done_by TEXT
)`);
db.exec("CREATE INDEX IF NOT EXISTS feedback_site ON feedback (owner, repo, status)");

export type Pin = { id: number; path: string; selector: string; snippet: string; html: string; note: string; author: string; role: string; status: "open" | "done"; created: number; doneAt: number | null; doneBy: string | null };

const COLS = "id, path, selector, snippet, html, note, author, role, status, created, done_at AS doneAt, done_by AS doneBy";

export const listPins = (owner: string, repo: string) => db.prepare(`SELECT ${COLS} FROM feedback WHERE owner = ? AND repo = ? ORDER BY status = 'done', created DESC LIMIT 500`).all(owner, repo) as Pin[];
export const pin = (owner: string, repo: string, id: number) => (db.prepare(`SELECT ${COLS} FROM feedback WHERE owner = ? AND repo = ? AND id = ?`).get(owner, repo, id) as Pin | undefined) ?? null;
export const openPins = (owner: string, repo: string) => (db.prepare("SELECT count(*) AS n FROM feedback WHERE owner = ? AND repo = ? AND status = 'open'").get(owner, repo) as { n: number }).n;

export const addPin = (owner: string, repo: string, p: Pick<Pin, "path" | "selector" | "snippet" | "html" | "note" | "author" | "role">) =>
  Number(
    db
      .prepare("INSERT INTO feedback (owner, repo, path, selector, snippet, html, note, author, role, status, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)")
      .run(owner, repo, p.path, p.selector, p.snippet, p.html, p.note, p.author, p.role, Date.now()).lastInsertRowid,
  );
export const setPinStatus = (owner: string, repo: string, id: number, status: Pin["status"], by: string) =>
  db.prepare("UPDATE feedback SET status = ?, done_at = ?, done_by = ? WHERE owner = ? AND repo = ? AND id = ?").run(status, status === "done" ? Date.now() : null, status === "done" ? by : null, owner, repo, id).changes > 0;
export const deletePin = (owner: string, repo: string, id: number) => db.prepare("DELETE FROM feedback WHERE owner = ? AND repo = ? AND id = ?").run(owner, repo, id).changes > 0;

/** The prompt a coding agent (Claude Code, Codex, Cursor) gets for open pins: where each one is and what to do. */
export const agentPrompt = (site: { owner: string; repo: string; branch: string }, pins: Pin[]) =>
  [
    `Client feedback for the website in ${site.owner}/${site.repo} (branch ${site.branch}). Make each change in the site's source, keep the design system, and commit.`,
    "",
    ...pins.map((p) =>
      [
        `F${p.id}. Page ${p.path} — ${p.author} (${p.role}): ${p.note}`,
        `   Element: ${p.html}${p.snippet ? ` showing "${p.snippet.slice(0, 160)}"` : ""}`,
        `   CSS path: ${p.selector}`,
      ].join("\n"),
    ),
    "",
    "When done, say which file you changed for each item (F1, F2 …).",
  ].join("\n");
