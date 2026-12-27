/**
 * Workspaces: every GitHub user owns one. Its websites are the repos they open
 * with Gitupcms; members join with an invite link and work through the owner's
 * GitHub token, limited by role and site scope.
 */

import { randomBytes } from "node:crypto";
import { db } from "./db.ts";

export const ROLES = {
  admin: "Manage members and site settings, and edit content",
  reviewer: "Edit content and approve changes for publishing",
  editor: "Create and edit content",
  viewer: "Read-only access",
} as const;
export type Role = keyof typeof ROLES;
export const isRole = (value: unknown): value is Role => typeof value === "string" && value in ROLES;

/** `null` means every website of the workspace, now and later. */
export type Scope = string[] | null;

const ROLE_RANK = `CASE m.role WHEN 'admin' THEN 0 WHEN 'reviewer' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END`;
// A member reaches a website when it is in the workspace and in the member's scope.
const IN_SCOPE = `(m.sites IS NULL OR EXISTS (SELECT 1 FROM json_each(m.sites) WHERE lower(value) = lower(s.owner || '/' || s.repo)))`;

const now = () => Math.floor(Date.now() / 1000);

export const workspaceName = (id: string) => {
  const user = db.prepare("SELECT name, githubUsername FROM user WHERE id = ?").get(id) as { name: string; githubUsername: string | null } | undefined;
  return user ? `${user.githubUsername ?? user.name}'s Workspace` : null;
};

const ownsWorkspace = (id: string) => Boolean(db.prepare("SELECT 1 FROM account WHERE userId = ? AND providerId = 'github'").get(id));

/** Workspaces the user can manage: their own (GitHub users) and those they are an admin of. */
export const managedWorkspaces = (userId: string) => {
  const ids = db.prepare("SELECT workspace_id AS id FROM member WHERE user_id = ? AND role = 'admin'").all(userId).map((r: any) => r.id as string);
  if (ownsWorkspace(userId)) ids.unshift(userId);
  return ids.map((id) => ({ id, name: workspaceName(id) ?? id, owner: id === userId }));
};

// --- Websites

export const addSite = (workspaceId: string, owner: string, repo: string) =>
  db.prepare("INSERT OR IGNORE INTO workspace_site (workspace_id, owner, repo) VALUES (?, ?, ?)").run(workspaceId, owner, repo);

export const listSites = (workspaceId: string) =>
  db.prepare("SELECT owner, repo, created_at AS createdAt FROM workspace_site WHERE workspace_id = ? ORDER BY created_at DESC").all(workspaceId) as {
    owner: string;
    repo: string;
    createdAt: number;
  }[];

export const removeSite = (workspaceId: string, owner: string, repo: string) =>
  db.prepare("DELETE FROM workspace_site WHERE workspace_id = ? AND owner = ? AND repo = ?").run(workspaceId, owner, repo).changes > 0;

// --- Members

export type Member = { userId: string; name: string; email: string; image: string | null; role: Role; sites: Scope; createdAt: number };

export const listMembers = (workspaceId: string) =>
  (
    db
      .prepare(
        `SELECT m.user_id AS userId, u.name, u.email, u.image, m.role, m.sites, m.created_at AS createdAt
         FROM member m JOIN user u ON u.id = m.user_id WHERE m.workspace_id = ? ORDER BY m.created_at`,
      )
      .all(workspaceId) as any[]
  ).map((m) => ({ ...m, sites: m.sites ? JSON.parse(m.sites) : null })) as Member[];

export const removeMember = (workspaceId: string, userId: string) =>
  db.prepare("DELETE FROM member WHERE workspace_id = ? AND user_id = ?").run(workspaceId, userId).changes > 0;

/** The strongest membership that reaches this repo, with the workspace owner's GitHub token. */
export const memberAccess = (userId: string, owner: string, repo: string) =>
  (db
    .prepare(
      `SELECT m.workspace_id AS workspaceId, m.role, a.accessToken AS token
       FROM member m
       JOIN workspace_site s ON s.workspace_id = m.workspace_id AND s.owner = ? AND s.repo = ?
       JOIN account a ON a.userId = m.workspace_id AND a.providerId = 'github' AND a.accessToken IS NOT NULL
       WHERE m.user_id = ? AND ${IN_SCOPE}
       ORDER BY ${ROLE_RANK} LIMIT 1`,
    )
    .get(owner, repo, userId) as { workspaceId: string; role: Role; token: string } | undefined) ?? null;

/** Every website a member can open, for their home page. */
export const memberSites = (userId: string) =>
  db
    .prepare(
      `SELECT DISTINCT s.owner, s.repo, m.role FROM member m
       JOIN workspace_site s ON s.workspace_id = m.workspace_id
       WHERE m.user_id = ? AND ${IN_SCOPE} ORDER BY s.created_at DESC`,
    )
    .all(userId) as { owner: string; repo: string; role: Role }[];

// --- Invite links

export type Invite = { token: string; workspaceId: string; role: Role; sites: Scope; expiresAt: number; createdAt: number };

const toInvite = (row: any): Invite | null => row ? { ...row, sites: row.sites ? JSON.parse(row.sites) : null } : null;

export const createInvite = (workspaceId: string, createdBy: string, role: Role, sites: Scope, days: number) => {
  const token = randomBytes(24).toString("base64url");
  db.prepare("INSERT INTO invite (token, workspace_id, role, sites, expires_at, created_by) VALUES (?, ?, ?, ?, ?, ?)").run(
    token,
    workspaceId,
    role,
    sites ? JSON.stringify(sites) : null,
    now() + days * 86400,
    createdBy,
  );
  return token;
};

/** A usable invite: unknown and expired tokens return null. */
export const getInvite = (token: string) =>
  toInvite(
    db
      .prepare("SELECT token, workspace_id AS workspaceId, role, sites, expires_at AS expiresAt, created_at AS createdAt FROM invite WHERE token = ? AND expires_at > ?")
      .get(token, now()),
  );

export const listInvites = (workspaceId: string) =>
  (
    db
      .prepare("SELECT token, workspace_id AS workspaceId, role, sites, expires_at AS expiresAt, created_at AS createdAt FROM invite WHERE workspace_id = ? AND expires_at > ? ORDER BY created_at DESC")
      .all(workspaceId, now()) as any[]
  ).map(toInvite) as Invite[];

export const revokeInvite = (workspaceId: string, token: string) =>
  db.prepare("DELETE FROM invite WHERE workspace_id = ? AND token = ?").run(workspaceId, token).changes > 0;

/** Joining again with a newer link replaces the old role and scope. */
export const acceptInvite = (invite: Invite, userId: string) =>
  db
    .prepare("INSERT OR REPLACE INTO member (workspace_id, user_id, role, sites) VALUES (?, ?, ?, ?)")
    .run(invite.workspaceId, userId, invite.role, invite.sites ? JSON.stringify(invite.sites) : null);

/** Email codes only go to members, or to someone holding a valid invite link. */
export const canReceiveCode = (email: string, inviteToken: string | null) =>
  Boolean(db.prepare("SELECT 1 FROM member m JOIN user u ON u.id = m.user_id WHERE lower(u.email) = lower(?) LIMIT 1").get(email)) ||
  Boolean(inviteToken && getInvite(inviteToken));

/** Removes members, invite links, integrations and the website list. GitHub repositories are not touched. */
export const deleteWorkspace = db.transaction((workspaceId: string) => {
  for (const table of ["member", "invite", "workspace_site", "integration"]) db.prepare(`DELETE FROM ${table} WHERE workspace_id = ?`).run(workspaceId);
});

/** The workspace if this user may manage it (owner or admin member), else null. */
export const findManagedWorkspace = (userId: string, id: string | undefined) => managedWorkspaces(userId).find((w) => w.id === id) ?? null;

/** The GitHub account behind a workspace. */
export const workspaceOwner = (id: string) =>
  db
    .prepare(
      `SELECT u.name, u.email, u.image, u.githubUsername AS login, a.accessToken IS NOT NULL AS active
       FROM user u LEFT JOIN account a ON a.userId = u.id AND a.providerId = 'github' WHERE u.id = ?`,
    )
    .get(id) as { name: string; email: string; image: string | null; login: string | null; active: number } | undefined;

/** Who can work on a site: the workspace's owner and the members that reach it. */
export const sitePeople = (workspaceId: string, owner: string, repo: string) => {
  const site = `${owner}/${repo}`.toLowerCase();
  const boss = db.prepare("SELECT id, name, email, image FROM user WHERE id = ?").get(workspaceId) as { id: string; name: string; email: string; image: string | null } | undefined;
  const members = listMembers(workspaceId).filter((m) => !m.sites || m.sites.some((s) => s.toLowerCase() === site));
  return [...(boss ? [boss] : []), ...members.map((m) => ({ id: m.userId, name: m.name, email: m.email, image: m.image }))].map((p) => ({ id: p.id, name: p.name || p.email, image: p.image }));
};
