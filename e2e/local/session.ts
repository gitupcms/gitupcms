import { createHmac, randomBytes } from "node:crypto";
import type { BrowserContext } from "@playwright/test";
import Database from "better-sqlite3";
import { BASE, DB, SECRET } from "../../playwright.local.config";

/** Signs a made-up user in: a row in the test database and the cookie Better Auth would set. */
export const signIn = async (context: BrowserContext, role: "owner" | "viewer" = "owner") => {
  const db = new Database(DB);
  const now = new Date();
  const later = new Date(Date.now() + 86_400_000).toISOString();
  const user = db.prepare("INSERT OR IGNORE INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)");
  for (const id of ["owner", "viewer"]) user.run(id, id === "owner" ? "Olga Owner" : "Vic Viewer", `${id}@example.com`, now.toISOString(), now.toISOString());
  db.prepare("INSERT OR IGNORE INTO account (id, accountId, providerId, userId, accessToken, createdAt, updatedAt) VALUES ('a', '1', 'github', 'owner', 'e2e', ?, ?)").run(now.toISOString(), now.toISOString());
  db.prepare("INSERT OR IGNORE INTO workspace_site (workspace_id, owner, repo) VALUES ('owner', 'e2e', 'site')").run();
  db.prepare("INSERT OR IGNORE INTO member (workspace_id, user_id, role) VALUES ('owner', 'viewer', 'viewer')").run();
  const token = randomBytes(24).toString("hex");
  db.prepare("INSERT INTO session (id, token, userId, expiresAt, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)").run(token.slice(0, 16), token, role, later, now.toISOString(), now.toISOString());
  db.close();
  const signed = `${token}.${createHmac("sha256", SECRET).update(token).digest("base64")}`;
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(signed), url: BASE },
    { name: "lang", value: "en", url: BASE },
  ]);
};
/** Configure site → Publishing. */
export const setPublishing = (mode: "direct" | "review") => {
  const db = new Database(DB);
  db.prepare("INSERT OR REPLACE INTO site_config (owner, repo, data) VALUES ('e2e', 'site', ?)").run(JSON.stringify({ publishing: { mode } }));
  db.close();
};
