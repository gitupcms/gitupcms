import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { editCorsHeaders, editOriginAllowed, rememberEditOrigin, signEditToken, verifyEditToken } from "./edittoken.ts";

const secret = () => randomBytes(32).toString("hex");
const sign = (overrides: Partial<{ userId: string; owner: string; repo: string; branch: string; origin: string }> = {}, opts: { secret?: string; ttlSec?: number; now?: number } = {}) =>
  signEditToken({ userId: "u1", owner: "acme", repo: "site", branch: "main", origin: "https://x.workers.dev", ...overrides }, { secret: opts.secret ?? secret(), ...opts });

test("sign + verify round-trips the payload", () => {
  const s = secret();
  const token = signEditToken({ userId: "u1", owner: "acme", repo: "site", branch: "main", origin: "https://x.workers.dev" }, { secret: s });
  const payload = verifyEditToken(token, { secret: s });
  assert.deepEqual(payload && { u: payload.u, o: payload.o, r: payload.r, b: payload.b, origin: payload.origin }, { u: "u1", o: "acme", r: "site", b: "main", origin: "https://x.workers.dev" });
  assert.ok(payload!.exp > Date.now() / 1000);
});

test("expired token is rejected", () => {
  const s = secret();
  const now = 1_700_000_000_000;
  const token = signEditToken({ userId: "u1", owner: "acme", repo: "site", branch: "main", origin: "https://x.workers.dev" }, { secret: s, ttlSec: 60, now });
  assert.ok(verifyEditToken(token, { secret: s, now }));
  assert.equal(verifyEditToken(token, { secret: s, now: now + 60_000 }), null);
  assert.equal(verifyEditToken(token, { secret: s, now: now + 61_000 }), null);
});

test("tampered payload is rejected", () => {
  const s = secret();
  const token = signEditToken({ userId: "u1", owner: "acme", repo: "site", branch: "main", origin: "https://x.workers.dev" }, { secret: s });
  const [value, sig] = token.split(".");
  const payload = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  payload.o = "evil";
  const forged = `${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${sig}`;
  assert.equal(verifyEditToken(forged, { secret: s }), null);
});

test("a different secret is rejected", () => {
  const token = sign({}, { secret: secret() });
  assert.equal(verifyEditToken(token, { secret: secret() }), null);
});

test("malformed tokens are rejected", () => {
  const s = secret();
  for (const bad of ["", "abc", ".", "a.", ".b", "a.b.c", "not-base64.signature", "e30."]) assert.equal(verifyEditToken(bad, { secret: s }), null);
  const token = sign({}, { secret: s });
  assert.equal(verifyEditToken(`${token}x`, { secret: s }), null);
});

test("missing secret throws instead of using a default", () => {
  const prev = process.env.BETTER_AUTH_SECRET;
  delete process.env.BETTER_AUTH_SECRET;
  try {
    assert.throws(() => signEditToken({ userId: "u1", owner: "acme", repo: "site", branch: "main", origin: "https://x.workers.dev" }));
    assert.throws(() => verifyEditToken("a.b"));
  } finally {
    if (prev !== undefined) process.env.BETTER_AUTH_SECRET = prev;
  }
});

test("CORS headers reflect the origin and never use a wildcard", () => {
  const origin = "https://x.workers.dev";
  assert.deepEqual(editCorsHeaders(origin), {
    "Access-Control-Allow-Origin": origin,
    Vary: "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
  });
  assert.equal(editCorsHeaders("*")["Access-Control-Allow-Origin"], undefined);
  assert.ok(!Object.values(editCorsHeaders(origin)).includes("*"));
});

test("remembered origin matches repo, branch, origin and expiry", () => {
  const now = 1_700_000_000_000;
  const exp = Math.floor(now / 1000) + 60;
  rememberEditOrigin("acme", "site", "main", "https://x.workers.dev", exp);
  assert.equal(editOriginAllowed("acme", "site", "main", "https://x.workers.dev", now), true);
  assert.equal(editOriginAllowed("acme", "site", "main", "https://evil.example", now), false);
  assert.equal(editOriginAllowed("acme", "other", "main", "https://x.workers.dev", now), false);
  assert.equal(editOriginAllowed("acme", "site", "dev", "https://x.workers.dev", now), false);
  assert.equal(editOriginAllowed("acme", "site", "main", "https://x.workers.dev", now + 61_000), false);
});
