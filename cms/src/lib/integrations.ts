/**
 * Media storage integrations (AWS S3 / S3-compatible, Cloudflare R2) per workspace.
 * Access keys are encrypted with AES-256-GCM using a key derived from BETTER_AUTH_SECRET.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { db } from "./db.ts";

export const PROVIDERS = { r2: "Cloudflare R2", s3: "AWS S3 / S3-compatible" } as const;
export type Provider = keyof typeof PROVIDERS;

export type Integration = {
  key: string;
  name: string;
  provider: Provider;
  accountId: string | null;
  region: string | null;
  endpoint: string | null;
  accessKeyHint: string;
  createdAt: number;
};
export type Credentials = { accessKeyId: string; secretAccessKey: string };

// Changing BETTER_AUTH_SECRET makes stored credentials unreadable; they must be added again.
const cipherKey = () => {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is required to store integration credentials.");
  return createHash("sha256").update(`gitupcms:integrations:${secret}`).digest();
};

export const encrypt = (text: string) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cipherKey(), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
};

export const decrypt = (value: string) => {
  const [iv, tag, data] = value.split(".").map((p) => Buffer.from(p, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", cipherKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
};

export class InvalidIntegration extends Error {}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Validates form input into a row; throws InvalidIntegration with a user-facing message. */
export const parseIntegration = (body: Record<string, unknown>) => {
  const provider = text(body.provider) as Provider;
  if (!(provider in PROVIDERS)) throw new InvalidIntegration("Pick a provider.");
  const name = text(body.name);
  if (!name || name.length > 60) throw new InvalidIntegration("Enter a display name (up to 60 characters).");
  const key = text(body.key);
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(key)) throw new InvalidIntegration("The integration key may only use lowercase letters, numbers and dashes.");
  const accessKeyId = text(body.accessKeyId);
  const secretAccessKey = text(body.secretAccessKey);
  if (!accessKeyId || !secretAccessKey) throw new InvalidIntegration("Enter the access key ID and secret access key.");
  const endpoint = text(body.endpoint) || null;
  if (endpoint) {
    let url: URL | null = null;
    try {
      url = new URL(endpoint);
    } catch {}
    if (url?.protocol !== "https:") throw new InvalidIntegration("The endpoint must be an https:// URL.");
  }
  const accountId = provider === "r2" ? text(body.accountId) : "";
  if (provider === "r2" && !/^[a-f0-9]{32}$/i.test(accountId)) throw new InvalidIntegration("Enter your Cloudflare account ID (32 characters).");
  const region = provider === "s3" ? text(body.region) || "us-east-1" : "auto";
  if (!/^[a-z0-9-]{1,30}$/.test(region)) throw new InvalidIntegration("Enter a valid region, like us-east-1.");
  return { provider, name, key, accountId: accountId || null, region, endpoint, credentials: { accessKeyId, secretAccessKey } };
};

/** Returns false when the key is already used in this workspace. */
export const addIntegration = (workspaceId: string, input: ReturnType<typeof parseIntegration>) =>
  db
    .prepare(
      `INSERT OR IGNORE INTO integration (workspace_id, key, name, provider, account_id, region, endpoint, access_key_hint, secret)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      workspaceId,
      input.key,
      input.name,
      input.provider,
      input.accountId,
      input.region,
      input.endpoint,
      input.credentials.accessKeyId.slice(-4),
      encrypt(JSON.stringify(input.credentials)),
    ).changes > 0;

export const listIntegrations = (workspaceId: string) =>
  db
    .prepare(
      `SELECT key, name, provider, account_id AS accountId, region, endpoint, access_key_hint AS accessKeyHint, created_at AS createdAt
       FROM integration WHERE workspace_id = ? ORDER BY created_at`,
    )
    .all(workspaceId) as Integration[];

export const removeIntegration = (workspaceId: string, key: string) =>
  db.prepare("DELETE FROM integration WHERE workspace_id = ? AND key = ?").run(workspaceId, key).changes > 0;

/** Decrypted keys, for server-side uploads only. */
export const integrationCredentials = (workspaceId: string, key: string) => {
  const row = db.prepare("SELECT secret FROM integration WHERE workspace_id = ? AND key = ?").get(workspaceId, key) as { secret: string } | undefined;
  return row ? (JSON.parse(decrypt(row.secret)) as Credentials) : null;
};

/** The S3 API endpoint: the custom one, R2's per-account host, or AWS's regional host. */
export const endpointOf = (i: Pick<Integration, "provider" | "accountId" | "region" | "endpoint">) =>
  i.endpoint ?? (i.provider === "r2" ? `https://${i.accountId}.r2.cloudflarestorage.com` : `https://s3.${i.region}.amazonaws.com`);
