/** Gitupcms app kit. Do not edit: the publish check compares these files with the originals. */
import { env as raw } from "cloudflare:workers";

type Result<T> = { results: T[]; meta: { changes: number } };
type Statement = {
  bind: (...values: (string | number | null)[]) => Statement;
  first: <T>() => Promise<T | null>;
  all: <T>() => Promise<Result<T>>;
  run: () => Promise<Result<never>>;
};
export type Database = { prepare: (sql: string) => Statement; batch: (statements: Statement[]) => Promise<unknown> };

type Stored = { body: ReadableStream; size: number; httpMetadata?: { contentType?: string } };
/** Private file storage (R2). Nothing in it has a public address: send a file from a page whose access is checked. */
export type Files = {
  get: (key: string) => Promise<Stored | null>;
  put: (key: string, body: ReadableStream | ArrayBuffer | Blob | string, options?: { httpMetadata?: { contentType?: string } }) => Promise<unknown>;
  delete: (key: string) => Promise<void>;
};

/** Secrets are set in the Gitupcms panel; code only ever names them. */
export const env = raw as unknown as {
  DB: Database;
  /** Missing while R2 is not switched on in the owner's Cloudflare account. */
  FILES?: Files;
  AUTH_SECRET?: string;
  /** Signs the panel's owner links. */
  OWNER_SECRET?: string;
  /** Origin of the Gitupcms panel that may show the owner pages in a frame. */
  PANEL_URL?: string;
  IYZICO_API_KEY?: string;
  IYZICO_SECRET_KEY?: string;
  IYZICO_URL?: string;
  RESEND_API_KEY?: string;
  RESEND_URL?: string;
  MAIL_FROM?: string;
};
export const db = env.DB;
export const files = env.FILES;

export const need = (name: keyof typeof env): string => {
  const value = env[name];
  if (typeof value !== "string" || !value) throw new Error(`${name} is not set. Add it in the Gitupcms panel.`);
  return value;
};

const bytes = (text: string) => new TextEncoder().encode(text);
export const hmac = async (secret: string, text: string) => {
  const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
};
/** Compares without leaking where two signatures differ. */
export const same = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
