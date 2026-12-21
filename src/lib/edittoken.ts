/**
 * Short-lived edit token for the live site: it lets a small script on the site call the visual edit API as the
 * signed-in editor. Signed with BETTER_AUTH_SECRET; never a built-in default.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const EDIT_TOKEN_TTL = 3600;

export type EditTokenPayload = { u: string; o: string; r: string; b: string; origin: string; exp: number };

const env = (name: string): string | undefined => process.env[name] || (import.meta as any).env?.[name] || undefined;

const secretOf = (secret?: string) => {
  const value = secret || env("BETTER_AUTH_SECRET");
  if (!value) throw new Error("BETTER_AUTH_SECRET is missing: cannot sign or verify edit tokens.");
  return value;
};

const b64 = (text: string) => Buffer.from(text, "utf8").toString("base64url");
const signature = (value: string, secret: string) => createHmac("sha256", secret).update(value).digest("base64url");

export const signEditToken = (
  { userId, owner, repo, branch, origin }: { userId: string; owner: string; repo: string; branch: string; origin: string },
  { secret, ttlSec = EDIT_TOKEN_TTL, now = Date.now() }: { secret?: string; ttlSec?: number; now?: number } = {},
) => {
  const payload: EditTokenPayload = { u: userId, o: owner, r: repo, b: branch, origin, exp: Math.floor(now / 1000) + ttlSec };
  const value = b64(JSON.stringify(payload));
  return `${value}.${signature(value, secretOf(secret))}`;
};

export const verifyEditToken = (token: string, { secret, now = Date.now() }: { secret?: string; now?: number } = {}): EditTokenPayload | null => {
  if (typeof token !== "string") return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".") || dot === token.length - 1) return null;
  const value = token.slice(0, dot);
  const key = secretOf(secret);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(signature(value, key));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let payload: any;
  try {
    payload = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object") return null;
  for (const key of ["u", "o", "r", "b", "origin"] as const) if (typeof payload[key] !== "string" || !payload[key]) return null;
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= now / 1000) return null;
  return { u: payload.u, o: payload.o, r: payload.r, b: payload.b, origin: payload.origin, exp: payload.exp };
};

const RENEW_DAYS = 30;

/**
 * Where to send a browser back to when its edit session can't be renewed: the site page it came from, with
 * `gitupcms_edit=none`. The origin comes from the signed (usually expired) token, so this is never an open redirect.
 */
export const renewReturn = (url: URL, { secret, now = Date.now() }: { secret?: string; now?: number } = {}): string | null => {
  const token = url.searchParams.get("renew");
  const payload = token && verifyEditToken(token, { secret, now: now - RENEW_DAYS * 86_400_000 });
  if (!payload) return null;
  const path = url.searchParams.get("path") ?? "";
  const target = new URL(/^\/(?!\/)/.test(path) ? path : "/", payload.origin);
  if (target.origin !== payload.origin) return null;
  target.searchParams.set("gitupcms_edit", "none");
  return target.href;
};

/** CORS headers for the one origin the token was issued for. Never "*". */
export const editCorsHeaders = (origin: string): Record<string, string> => {
  if (!origin || origin === "*") return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origin,
    Vary: "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
  };
};
