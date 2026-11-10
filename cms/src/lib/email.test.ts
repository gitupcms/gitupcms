import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFrom, parseSmtpUrl } from "./email.ts";

test("EMAIL_FROM with and without a name", () => {
  assert.deepEqual(parseFrom("Gitupcms <noreply@gitupcms.com>"), { fromName: "Gitupcms", from: "noreply@gitupcms.com" });
  assert.deepEqual(parseFrom('"Gitupcms Team" <a@b.co>'), { fromName: "Gitupcms Team", from: "a@b.co" });
  assert.deepEqual(parseFrom("a@b.co"), { from: "a@b.co" });
});

test("SMTP_URL: TLS, STARTTLS, encoded password, bad scheme", () => {
  assert.deepEqual(parseSmtpUrl("smtps://u:p@mail.x.com"), { host: "mail.x.com", port: 465, user: "u", pass: "p", secure: true });
  assert.deepEqual(parseSmtpUrl("smtp://me%40x.com:p%2Fw@127.0.0.1:2525"), { host: "127.0.0.1", port: 2525, user: "me@x.com", pass: "p/w", secure: false });
  assert.throws(() => parseSmtpUrl("https://x.com"));
});
