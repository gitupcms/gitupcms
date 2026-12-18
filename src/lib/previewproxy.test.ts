import { test } from "node:test";
import assert from "node:assert/strict";

process.env.PREVIEW_HOST = "https://*.preview.example.com";
process.env.BETTER_AUTH_SECRET = "test-secret-test-secret-test-secret-123";
const { enterUrl, livePreviewEnabled, previewId, verify } = await import("./previewproxy.ts");

test("enter links open only their own subdomain, and expire", () => {
  assert.equal(livePreviewEnabled(), true);
  const id = previewId("o/r/main");
  assert.match(id, /^[a-z0-9]{20}$/);
  assert.notEqual(previewId("o/r/dev"), id);
  const url = new URL(enterUrl("o/r/main", "http://localhost:5000", "/about"));
  assert.equal(url.host, `${id}.preview.example.com`);
  assert.equal(url.searchParams.get("to"), "/about");
  const t = url.searchParams.get("t")!;
  assert.equal(verify(t, id), true);
  assert.equal(verify(t, previewId("o/r/dev")), false);
  assert.equal(verify(`${t.slice(0, -2)}xx`, id), false);
  const [, exp] = t.split(".");
  assert.equal(verify(t.replace(`.${exp}.`, `.${Number(exp) + 1}.`), id), false);
});
