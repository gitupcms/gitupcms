/** Keys an app needs on Cloudflare: typed in the panel, stored encrypted, sent only to the owner's own Worker. */
import { createHmac } from "node:crypto";
import { db } from "./db.ts";
import { decrypt, encrypt } from "./integrations.ts";

db.exec(`CREATE TABLE IF NOT EXISTS app_secret (
  owner TEXT NOT NULL COLLATE NOCASE,
  repo TEXT NOT NULL COLLATE NOCASE,
  name TEXT NOT NULL,
  value TEXT NOT NULL,
  hint TEXT NOT NULL,
  PRIMARY KEY (owner, repo, name)
)`);

export const SECRETS = ["IYZICO_API_KEY", "IYZICO_SECRET_KEY", "IYZICO_URL", "RESEND_API_KEY", "MAIL_FROM"] as const;
export type SecretName = (typeof SECRETS)[number];
export const isSecret = (name: unknown): name is SecretName => SECRETS.includes(name as SecretName);
export const IYZICO_URLS = ["https://sandbox-api.iyzipay.com", "https://api.iyzipay.com"];

type Repo = { owner: string; repo: string };
const put = db.prepare("INSERT INTO app_secret (owner, repo, name, value, hint) VALUES (?, ?, ?, ?, ?) ON CONFLICT (owner, repo, name) DO UPDATE SET value = excluded.value, hint = excluded.hint");
const all = db.prepare("SELECT name, value, hint FROM app_secret WHERE owner = ? AND repo = ?");
const drop = db.prepare("DELETE FROM app_secret WHERE owner = ? AND repo = ? AND name = ?");

export const saveSecret = (site: Repo, name: SecretName, value: string) => {
  if (!value) return void drop.run(site.owner, site.repo, name);
  // Settings that are not secret are shown in full; of a key only its last characters.
  const open = name === "MAIL_FROM" || name === "IYZICO_URL";
  put.run(site.owner, site.repo, name, encrypt(value), open ? value : value.length > 12 ? `••••${value.slice(-4)}` : "••••");
};
/** What the panel shows: never a key itself. */
export const secretHints = (site: Repo) => Object.fromEntries((all.all(site.owner, site.repo) as { name: string; hint: string }[]).map((r) => [r.name, r.hint])) as Partial<Record<SecretName, string>>;

/** The site's own signing keys, made from this Gitupcms's secret, so there is nothing to type or store. */
const derived = (site: Repo, what: string) => {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set.");
  return createHmac("sha256", secret).update(`app:${site.owner}/${site.repo}:${what}`.toLowerCase()).digest("hex");
};

/** Everything the Worker gets. */
export const workerSecrets = (site: Repo, panel: string): Record<string, string> => ({
  AUTH_SECRET: derived(site, "auth"),
  OWNER_SECRET: derived(site, "owner"),
  PANEL_URL: panel,
  ...Object.fromEntries((all.all(site.owner, site.repo) as { name: string; value: string }[]).map((r) => [r.name, decrypt(r.value)])),
});

/** An owner page of the live site, signed for one minute (the kit's middleware turns it into a cookie). */
export const ownerUrl = (site: Repo, origin: string, path: string, now = Date.now()) => {
  const until = Math.floor(now / 1000) + 60;
  const url = new URL(path, origin);
  if (url.origin !== new URL(origin).origin) throw new Error("Not a page of this site.");
  url.searchParams.set("gitupcms_owner", `${until}.${createHmac("sha256", derived(site, "owner")).update(`link:${until}`).digest("hex")}`);
  return url.href;
};
