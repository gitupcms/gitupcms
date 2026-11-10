import Database from "better-sqlite3";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const wanted = process.env.DB_PATH || "data/gitupcms.db";
// shortcut: a database created before the rename is still named wuppycms.db; remove this once every server has renamed it.
const before = wanted.replace(/gitupcms\.db$/, "wuppycms.db");
const path = !existsSync(wanted) && existsSync(before) ? before : wanted;
mkdirSync(dirname(path), { recursive: true });

export const db = new Database(path);
db.pragma("journal_mode = WAL");

// GitHub blob text keyed by sha. A sha never changes content, so entries never go stale.
db.exec(`CREATE TABLE IF NOT EXISTS blob_cache (
  sha TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
)`);

// Workspaces are keyed by the owner's user id (one per GitHub user).
db.exec(`DROP TABLE IF EXISTS collaborator`);
db.exec(`CREATE TABLE IF NOT EXISTS workspace_site (
  workspace_id TEXT NOT NULL,
  owner TEXT NOT NULL COLLATE NOCASE,
  repo TEXT NOT NULL COLLATE NOCASE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (workspace_id, owner, repo)
)`);
// sites: JSON array of "owner/repo", or NULL for every website of the workspace.
db.exec(`CREATE TABLE IF NOT EXISTS member (
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  sites TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (workspace_id, user_id)
)`);
db.exec(`CREATE TABLE IF NOT EXISTS invite (
  token TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  role TEXT NOT NULL,
  sites TEXT,
  expires_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
)`);
// Object storage credentials per workspace. `secret` is encrypted (see integrations.ts).
db.exec(`CREATE TABLE IF NOT EXISTS integration (
  workspace_id TEXT NOT NULL,
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  account_id TEXT,
  region TEXT,
  endpoint TEXT,
  access_key_hint TEXT NOT NULL,
  secret TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (workspace_id, key)
)`);

// Media details live here, not in the repo, so editing alt text needs no commit.
db.exec(`CREATE TABLE IF NOT EXISTS media_meta (
  owner TEXT NOT NULL COLLATE NOCASE,
  repo TEXT NOT NULL COLLATE NOCASE,
  path TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  alt TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  credit TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (owner, repo, path)
)`);

// Last commit date per file version; keyed by blob sha so a new version refetches.
db.exec(`CREATE TABLE IF NOT EXISTS media_date (
  owner TEXT NOT NULL COLLATE NOCASE,
  repo TEXT NOT NULL COLLATE NOCASE,
  path TEXT NOT NULL,
  sha TEXT NOT NULL,
  date TEXT NOT NULL,
  PRIMARY KEY (owner, repo, path, sha)
)`);

// Per-site settings that don't belong in the repo. preview_url: the site to show in the visual editor.
db.exec(`CREATE TABLE IF NOT EXISTS site_setting (
  owner TEXT NOT NULL COLLATE NOCASE,
  repo TEXT NOT NULL COLLATE NOCASE,
  preview_url TEXT,
  PRIMARY KEY (owner, repo)
)`);

// Plugins switched on per site (see plugins.ts).
db.exec(`CREATE TABLE IF NOT EXISTS site_plugin (
  owner TEXT NOT NULL COLLATE NOCASE,
  repo TEXT NOT NULL COLLATE NOCASE,
  plugin TEXT NOT NULL,
  enabled_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (owner, repo, plugin)
)`);
