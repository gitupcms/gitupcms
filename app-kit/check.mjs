/**
 * The checks an app has to pass before it can be published. The AI that writes the app never sees or edits this file.
 *
 *   node check.mjs <site folder> [--serve <port>]
 *
 * Builds the site, runs the build on a fresh local database with stand-ins for iyzico and e-mail (services.mjs), then acts as
 * buyers, strangers and the owner. Prints one JSON line per check: { "id", "ok", "detail" }. `detail` tells the AI what to fix.
 * Exit code 0 = everything passed. With --serve a copy that passed keeps running on <port> with fresh sample data, to try by hand
 * (see serve.mjs); its last line is { "id": "serve", "ok": true }.
 * What the app has is read from src/server/app.json: "routes" and "test".
 */
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { serve } from "./serve.mjs";
import { startServices } from "./services.mjs";

const site = resolve(process.argv[2] ?? ".");
const servePort = process.argv[3] === "--serve" ? Number(process.argv[4]) : 0;
const kit = join(dirname(fileURLToPath(import.meta.url)), "kit");
const results = [];
const report = (id, problems) => {
  const line = { id, ok: !problems.length, ...(problems.length && { detail: problems.slice(0, 8).join("\n") }) };
  results.push(line);
  console.log(JSON.stringify(line));
  return line.ok;
};
const filesIn = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)) : []);
const clean = (path) => path.replace(/\/+$/, "") || "/";

// ---- 1. The code
const problems = [];
const kitFiles = filesIn(kit).map((f) => relative(kit, f)).filter((f) => f.startsWith("src/"));
for (const f of kitFiles)
  if (!existsSync(join(site, f)) || readFileSync(join(site, f), "utf8") !== readFileSync(join(kit, f), "utf8")) problems.push(`${f} belongs to the kit and must stay exactly as it was. Restore it and put your code in other files.`);
let app = { routes: [], test: {} };
try {
  app = { test: {}, ...JSON.parse(readFileSync(join(site, "src/server/app.json"), "utf8")) };
  if (!Array.isArray(app.routes)) throw new Error('"routes" is missing');
} catch (e) {
  problems.push(`src/server/app.json can't be read: ${e.message}`);
  app = { routes: [], test: {} };
}
const params = app.test.params ?? {};
const own = filesIn(join(site, "src")).filter((f) => /\.(astro|[cm]?[jt]sx?|sql)$/.test(f) && !kitFiles.includes(relative(site, f)));
for (const f of own) {
  const name = relative(site, f);
  const text = readFileSync(f, "utf8");
  if (/\b(insert\s+(or\s+\w+\s+)?into|replace\s+into|update|delete\s+from|drop\s+table|alter\s+table|trigger\b[^;]*\bon)\s+(if\s+exists\s+)?["'`[]*(gc_order|user|session|account|verification|rateLimit)\b/i.test(text))
    problems.push(`${name} writes to a kit table. Use checkout, grant and refundOrder from "@/server/kit/orders"; sign-in tables are never written by hand.`);
  if (/^src\/middleware\b/.test(name)) problems.push(`${name}: only the kit's src/middleware.ts may exist.`);
  const page = /^src\/pages\/(.+)\.(astro|[jt]s)$/.exec(name);
  if (page && /export\s+const\s+prerender\s*=\s*false/.test(text)) {
    const path = clean(`/${page[1].replace(/(^|\/)index$/, "")}`);
    if (!app.routes.some((r) => clean(r.path) === path)) problems.push(`${name} is a server page but "${path}" is not in "routes" of src/server/app.json.`);
  }
}
if (/addMiddleware/.test(readFileSync(join(site, "astro.config.mjs"), "utf8"))) problems.push("astro.config.mjs must not add middleware.");
for (const r of app.routes) {
  if (!["public", "user", "paid", "owner"].includes(r.access)) problems.push(`${r.path}: "access" must be public, user, paid or owner.`);
  const names = [...r.path.matchAll(/\[(?:\.\.\.)?(\w+)\]/g)].map((m) => m[1]);
  for (const n of names) if (!(n in params)) problems.push(`${r.path}: give "test.params.${n}" a value that exists in src/server/seed.sql.`);
  if (r.access === "paid" && !r.item) problems.push(`${r.path}: a paid page needs "item".`);
  if (r.access === "paid" && names.length && !names.some((n) => r.item?.includes(`[${n}]`))) problems.push(`${r.path}: "item" has to name what is bought with a part of the address, or buying one thing opens all of them.`);
}
const paidItems = app.routes.filter((r) => r.access === "paid");
const sells = app.test.sell ?? [];
const fill = (text, values = params) => text.replace(/\[(?:\.\.\.)?(\w+)\]/g, (_, n) => values[n] ?? "");
for (const s of sells) if (s.stock !== undefined && (!Array.isArray(s.values) || new Set(s.values).size < 8 || (s.path.match(/\[/g) ?? []).length !== 1)) problems.push(`${s.path}: with "stock" the "sell" entry needs "values": eight more values of its one [param] that can be bought.`);
if (own.some((f) => /\bstock\s*:/.test(readFileSync(f, "utf8")) && /\bcheckout\b/.test(readFileSync(f, "utf8"))) && !sells.some((s) => s.stock !== undefined)) problems.push('checkout is called with "stock", so the entry in "test.sell" needs "stock" and "values".');
for (const r of paidItems) if (r.item && !sells.some((s) => fill(s.item) === fill(r.item))) problems.push(`${r.path} needs "${r.item}", but no entry in "test.sell" sells it.`);
if (own.some((f) => /\bcheckout\b/.test(readFileSync(f, "utf8"))) && !sells.length) problems.push('The app sells something, but "test.sell" in src/server/app.json is empty.');
if (!report("code", problems)) process.exit(1);

// ---- 2. Build and start
const temp = mkdtempSync(join(tmpdir(), "gc-check-"));
const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false", ASTRO_TELEMETRY_DISABLED: "1", NO_COLOR: "1" };
const bin = (name) => join(site, "node_modules/.bin", name);
const tail = (text) => text.replace(/\x1b\[[\d;]*m/g, "").replace(/^.*\[WARN\].*\n?/gm, "").replace(/\n{2,}/g, "\n").trim().split("\n").slice(-25).join("\n");
const run = (name, args, tries = 3) => {
  const r = spawnSync(bin(name), args, { cwd: site, env, encoding: "utf8", timeout: 240_000 });
  const out = `${r.stdout}\n${r.stderr}`;
  // Another check or dev server took the debug port in the same moment: that says nothing about the site.
  if (r.status !== 0 && tries > 1 && /EADDRINUSE|address already in use/i.test(out)) return run(name, args, tries - 1);
  return r.status === 0 ? null : tail(out);
};
let worker;
let services;
let log = "";
const stop = (code) => {
  if (worker?.pid) try { process.kill(-worker.pid, "SIGKILL"); } catch {}
  services?.close();
  rmSync(temp, { recursive: true, force: true });
  process.exit(code);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(1));
process.on("uncaughtException", (e) => { report("run", [String(e?.stack ?? e), tail(log)]); stop(1); });

const built = run("astro", ["build"]);
if (!report("build", built ? [built] : [])) stop(1);
const seed = join(site, "src/server/seed.sql");
const freePort = () => new Promise((done) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => done(port)); }); });
const OWNER_SECRET = randomBytes(32).toString("hex");
/** Runs the build on a new database with the sample data. */
const start = async (dir) => {
  const local = ["--local", "--persist-to", dir];
  const failed = run("wrangler", ["d1", "migrations", "apply", "DB", ...local]) ?? (existsSync(seed) ? run("wrangler", ["d1", "execute", "DB", ...local, "--yes", "--file", seed]) : null);
  if (failed) return { failed };
  const [port, inspector] = [await freePort(), await freePort()];
  const vars = { ...services.vars, AUTH_SECRET: randomBytes(32).toString("hex"), OWNER_SECRET, PANEL_URL: "https://panel.example.com" };
  worker = spawn(bin("wrangler"), ["dev", "--port", String(port), "--ip", "127.0.0.1", "--inspector-port", String(inspector), ...local, "--show-interactive-dev-session=false", ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])], { cwd: site, env, detached: true });
  for (const stream of [worker.stdout, worker.stderr]) stream.on("data", (d) => (log = (log + d).slice(-20_000)));
  return { origin: `http://localhost:${port}` };
};
const answers = async (origin) => {
  for (let i = 0; i < 240 && worker.exitCode === null; i++) {
    try { await fetch(origin, { redirect: "manual" }); return true; } catch { await new Promise((r) => setTimeout(r, 250)); }
  }
  return false;
};
services = await startServices();
const started = await start(temp);
if (!report("database", started.failed ? [started.failed] : [])) stop(1);
const { origin } = started;

/** A browser with its own cookies that does not follow redirects by itself. */
const visitor = () => {
  const jar = new Map();
  const go = async (path, { form, headers, from = origin } = {}) => {
    const url = new URL(path, origin);
    // node:http and not fetch: only it can say "navigate", which Cloudflare's asset server treats differently.
    const res = await new Promise((done, fail) => {
      const r = request(url, { method: form ? "POST" : "GET", timeout: 30_000, headers: { "sec-fetch-mode": "navigate", cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...(form && { origin: from, "content-type": "application/x-www-form-urlencoded" }), ...headers } }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c)).on("end", () => done({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() })).on("error", fail);
      });
      r.on("timeout", () => r.destroy(new Error(`${path} did not answer within 30 seconds`))).on("error", fail).end(form && String(form));
    });
    for (const c of res.headers["set-cookie"] ?? []) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c); v && !/max-age=0/i.test(c) ? jar.set(k, v) : jar.delete(k); }
    return { status: res.status, to: res.headers.location ?? null, text: res.text, type: res.headers["content-type"] ?? "" };
  };
  return { go, jar };
};
const stranger = visitor();
if (!(await answers(origin))) { report("start", [`The site did not start.\n${tail(log)}`]); stop(1); }
const sqlite = filesIn(join(temp, "v3/d1")).find((f) => f.endsWith(".sqlite") && !f.endsWith("metadata.sqlite"));
const query = (sql, ...values) => { const d = new DatabaseSync(sqlite, { readOnly: true }); try { return d.prepare(sql).get(...values); } finally { d.close(); } };

const decode = (t) => t.replace(/&#(x?)([\da-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)].slice(1).map((m) => [m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4] ?? "")]));
/** The POST forms on a page, filled in the way a person would. */
const formsOf = (html, path) =>
  [...html.matchAll(/(<form\b[^>]*>)([\s\S]*?)<\/form>/gi)].map(([, open, body]) => {
    const form = attrs(open);
    const fields = {};
    for (const [tag] of body.matchAll(/<(?:input|button|textarea|select)\b[^>]*>/gi)) {
      const a = attrs(tag);
      if (!a.name || a.type === "file" || ((a.type === "checkbox" || a.type === "radio") && !("checked" in a) && !("required" in a))) continue;
      fields[a.name] = a.value || (a.type === "email" ? "ayse@example.com" : a.type === "tel" ? "+905350000000" : a.type === "number" ? a.min || "1" : a.type === "date" ? "2030-01-15" : /^<button/i.test(tag) ? "" : "Ayşe Yılmaz");
    }
    for (const [, tag, options] of body.matchAll(/(<select\b[^>]*>)([\s\S]*?)<\/select>/gi)) { const n = attrs(tag).name; const first = [...options.matchAll(/<option\b[^>]*>/gi)].map((o) => attrs(o[0]).value).find(Boolean); if (n && first) fields[n] = first; }
    return { method: (form.method ?? "get").toLowerCase(), action: new URL(form.action || path, new URL(path, origin)).href, fields };
  }).filter((f) => f.method === "post");
const submit = (who, form, extra = {}, o = {}) => who.go(form.action, { form: new URLSearchParams({ ...form.fields, ...extra }), ...o });
const textsOf = (html) => new Set(decode(html.replace(/<(script|style|svg|head)\b[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, "\n")).split("\n").map((t) => t.trim()).filter((t) => t.length > 3));
const pathOf = (r, values) => { const p = fill(r.path, values); return /\.\w+$/.test(p) ? p : `${clean(p)}/`.replace("//", "/"); };
const routes = (access) => app.routes.filter((r) => r.access === access);
const crash = (path) => `${path} crashed:\n${tail(log)}`;

const signIn = async (email) => {
  const who = visitor();
  const page = await who.go("/giris/");
  const form = formsOf(page.text, "/giris/")[0];
  if (!form) throw new Error("/giris/ has no POST form with an e-mail field.");
  const key = Object.keys(form.fields).find((k) => /mail/i.test(k)) ?? "email";
  await submit(who, form, { [key]: email });
  const mail = services.mails.find((m) => m.to.includes(email));
  const link = /https?:\/\/\S+/.exec(mail?.text ?? "")?.[0];
  if (!link) throw new Error(`/giris/ sent no sign-in e-mail.\n${tail(log)}`);
  await who.go(link);
  return who;
};
const ownerLink = (path, secret = OWNER_SECRET, until = Math.floor(Date.now() / 1000) + 60) => `${path}?gitupcms_owner=${until}.${createHmac("sha256", secret).update(`link:${until}`).digest("hex")}`;

const needsUsers = app.routes.some((r) => r.access === "user" || r.access === "paid");
const AYSE = "ayse-gizli@example.com";
let ayse, mehmet;
if (needsUsers) {
  let error;
  try { [ayse, mehmet] = [await signIn(AYSE), await signIn("mehmet@example.com")]; } catch (e) { error = e.message; }
  if (!error && !query('SELECT 1 AS yes FROM "session"')) error = "The link in the sign-in e-mail did not sign the visitor in.";
  if (!report("sign-in", error ? [error] : [])) stop(1);
}

// ---- 3. Who may open what
{
  const bad = [];
  for (const r of routes("public")) { const res = await stranger.go(pathOf(r)); if (res.status >= 400) bad.push(res.status >= 500 ? crash(pathOf(r)) : `${pathOf(r)} answers ${res.status} to a visitor.`); }
  for (const r of routes("user")) { const res = await mehmet.go(pathOf(r)); if (res.status >= 500) bad.push(crash(pathOf(r))); }
  report("pages-open", bad);
}
if (needsUsers) {
  const bad = [];
  for (const r of [...routes("user"), ...paidItems]) { const res = await stranger.go(pathOf(r)); if (res.status === 200) bad.push(`${pathOf(r)} opens without signing in.`); }
  report("needs-sign-in", bad);
}
const owner = visitor();
if (routes("owner").length) {
  const bad = [];
  for (const r of routes("owner")) {
    const path = pathOf(r);
    const tries = [[stranger, path], [stranger, ownerLink(path, "wrong")], [stranger, ownerLink(path, OWNER_SECRET, 1)], ...(ayse ? [[ayse, path]] : [])];
    for (const [who, address] of tries) if ((await who.go(address)).status !== 403) bad.push(`${path} opens for someone who is not the owner.`);
    const forged = await stranger.go(path, { headers: { cookie: `gc_owner=${Math.floor(Date.now() / 1000) + 999}.${"0".repeat(64)}` } });
    if (forged.status !== 403) bad.push(`${path} accepts a forged owner cookie.`);
  }
  report("owner-only", bad);
  const closed = [];
  await owner.go(ownerLink(pathOf(routes("owner")[0])));
  for (const r of routes("owner")) { const res = await owner.go(pathOf(r)); if (res.status !== 200) closed.push(res.status >= 500 ? crash(pathOf(r)) : `${pathOf(r)} answers ${res.status} to the owner.`); }
  report("owner-opens", closed);
}

// ---- 4. Buying
const lines = { price: [], unpaid: [], forged: [], bought: [], twice: [], others: [], refund: [], "owner-sees": [] };
for (const sell of sells) {
  /** What is bought: "test.params" for the main purchase; a limited item uses another value for every attempt. */
  const thing = (values) => {
    const item = fill(sell.item, values);
    return { path: pathOf(sell, values), item, locked: paidItems.filter((r) => fill(r.item, values) === item).map((r) => pathOf(r, values)) };
  };
  const main = thing(params);
  const param = /\[(\w+)\]/.exec(sell.path)?.[1];
  const spare = [...(sell.stock !== undefined ? sell.values : [])];
  const next = () => (sell.stock !== undefined ? thing({ ...params, [param]: String(spare.shift()) }) : main);
  const { path, item, locked } = main;
  const opens = async (who, at = main) => { for (const p of at.locked) if ((await who.go(p)).status === 200) return p; return null; };
  const price = Object.values(query(fill(sell.price)) ?? {})[0];
  if (!Number.isInteger(price)) { lines.bought.push(`"test.sell.price" for ${path} has to select a price in kuruş from the seed data.`); continue; }

  /** Starts a purchase and returns the payment iyzico was asked for. */
  const order = async (who, extra, { path } = main) => {
    const page = await who.go(path);
    const form = formsOf(page.text, path).find((f) => clean(new URL(f.action).pathname) === clean(path)) ?? formsOf(page.text, path)[0];
    if (!form) throw new Error(page.status >= 500 ? crash(path) : `${path} (status ${page.status}) has no POST form that starts the payment.${sell.stock !== undefined ? " (Nobody has bought this one before.)" : " A buyer who started a payment without finishing it, and other buyers, must still be able to buy it."}`);
    const res = await submit(who, form, extra?.(form.fields));
    const token = new URL(res.to ?? "x:", origin).searchParams.get("token");
    const payment = services.payments.get(token);
    return payment ? { token, payment } : { res };
  };
  const callback = (token) => stranger.go("/odeme/donus", { form: new URLSearchParams({ token }), from: services.base });
  const notice = (token) => fetch(`${origin}/api/odeme/bildirim`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, status: "SUCCESS", paymentStatus: "SUCCESS", iyziEventType: "CHECKOUT_FORM_AUTH" }) });

  try {
    const free = await opens(mehmet);
    if (free) lines.unpaid.push(`${free} opens without a payment.`);

    // The price in the form (hidden fields, extra fields) must not matter.
    const first = next();
    const cheap = await order(mehmet, (fields) => ({ ...Object.fromEntries(Object.entries(fields).filter(([, v]) => /^\d+([.,]\d+)?$/.test(v)).map(([k]) => [k, "1"])), price: "1", amount: "1", total: "1", fiyat: "1", tutar: "1" }), first);
    if (cheap.payment && Math.round(parseFloat(cheap.payment.amount) * 100) !== price) lines.price.push(`${path}: the buyer can set the price. iyzico was asked for ${cheap.payment.amount} TL instead of ${price / 100} TL. Read the price from the database.`);

    const early = await opens(mehmet, first);
    if (early) lines.forged.push(`${early} opens as soon as the payment is started, before it is made.`);

    // Notices for a payment that did not happen, is for less, or is not signed by iyzico.
    for (const [what, change] of [["not paid", {}], ["refused", { status: "FAILURE" }], ["for 1 TL", { status: "SUCCESS", amount: "1.00" }], ["for another order", { status: "SUCCESS", forge: { basketId: "other" } }], ["not signed by iyzico", { status: "SUCCESS", badSignature: true }]]) {
      const at = next();
      const { token, payment } = await order(mehmet, undefined, at);
      if (!token) continue;
      Object.assign(payment, change);
      await notice(token);
      await callback(token);
      const open = await opens(mehmet, at);
      if (open || query("SELECT 1 AS yes FROM gc_order WHERE token = ? AND status = 'paid'", token)) lines.forged.push(`A payment that is ${what} counts as paid${open ? `; ${open} opens` : ""}.`);
    }
    await notice("made-up-token");

    const bought = await order(ayse);
    if (!bought.payment) throw new Error(`${path}: the form did not lead to iyzico's page (status ${bought.res.status}).${bought.res.status >= 500 ? `\n${tail(log)}` : ""}`);
    if (Math.round(parseFloat(bought.payment.amount) * 100) !== price) lines.price.push(`${path}: iyzico was asked for ${bought.payment.amount} TL, the database says ${price / 100} TL.`);
    bought.payment.status = "SUCCESS";
    const back = await callback(bought.token);
    const row = query("SELECT id, item, status FROM gc_order WHERE token = ?", bought.token);
    if (row.status !== "paid") lines.bought.push(`After paying on ${path} the order is "${row.status}".\n${tail(log)}`);
    if (row.item !== item) lines.bought.push(`${path} sells "${row.item}", but "test.sell" says "${item}".`);
    const result = await ayse.go(back.to ?? "/");
    if (result.status !== 200) lines.bought.push(`After paying, ${back.to} answers ${result.status} to the buyer.`);
    const inside = new Map();
    for (const p of locked) { const res = await ayse.go(p); inside.set(p, res); if (res.status >= 400 && !(res.status === 404 && /\/(dosya|file|download)s?\/?$/.test(p))) lines.bought.push(res.status >= 500 ? crash(p) : `${p} answers ${res.status} to the buyer.`); }

    // The last one, wanted by two people at the same moment, and once more after it was sold.
    if (sell.stock === 1) {
      const last = next();
      const both = (await Promise.allSettled([order(ayse, undefined, last), order(mehmet, undefined, last)])).flatMap((r) => (r.status === "fulfilled" && r.value.payment ? [r.value] : []));
      for (const b of both) { b.payment.status = "SUCCESS"; await callback(b.token); }
      const late = await order(mehmet, undefined, main).catch(() => null);
      if (late?.payment) { late.payment.status = "SUCCESS"; await callback(late.token); }
      if (!both.length) lines.twice.push(`${last.path}: when two people want the same one at the same moment, neither can buy it.`);
      for (const at of [last, main]) {
        const { n } = query("SELECT COUNT(*) AS n FROM gc_order WHERE item = ? AND status = 'paid'", at.item);
        if (n > 1) lines.twice.push(`${at.path} was sold ${n} times. Pass "stock: 1" to checkout.`);
      }
      if (both.length > 1 || late?.payment) lines.twice.push(`${last.path}: a second buyer is sent to pay for something that is taken. Pass "stock: 1" to checkout and show a message when it returns null.`);
    }

    // Another signed-in visitor, and everyone else.
    const other = await opens(mehmet);
    if (other) lines.others.push(`${other} opens for someone else after one person has bought it.`);
    const theirs = await mehmet.go(back.to ?? "/");
    if (theirs.status === 200) lines.others.push(`${back.to} shows one buyer's order to another. Look it up with the signed-in user's id.`);
    const open = new Set();
    for (const [who, list] of [[stranger, [{ path: "/" }, ...routes("public")]], [mehmet, [...routes("public"), ...routes("user")]]])
      for (const r of list) { const { text } = await who.go(pathOf(r)); if (text.includes(AYSE)) lines.others.push(`${pathOf(r)} shows another member's e-mail address.`); for (const t of textsOf(text)) open.add(t); }
    // A paid list may repeat public titles, so this only fails when none of the paid pages has a text of its own.
    const texts = [...inside.values()].filter((r) => r.status === 200 && /html/.test(r.type)).flatMap((r) => [...textsOf(r.text)]).filter((t) => t.length > 25);
    if (texts.length && texts.every((t) => open.has(t))) lines.unpaid.push(`Everything on the paid pages (${locked.join(", ")}) can also be read on a page that is open to all.`);

    // The owner sees the buyer and gives the money back.
    let refundForm;
    let seen = false;
    for (const r of routes("owner")) { const { text } = await owner.go(pathOf(r)); seen ||= text.includes(AYSE); refundForm ??= formsOf(text, pathOf(r)).find((f) => Object.values(f.fields).includes(row.id)); }
    if (!seen) lines["owner-sees"].push("No owner page lists who bought.");
    if (!refundForm) lines.refund.push("No owner page has a refund form with the order's id in it (call refundOrder).");
    else {
      await submit(owner, refundForm);
      await submit(owner, refundForm);
      const count = services.refunds.filter((x) => x.transaction === `tx-${row.id}`).length;
      if (count !== 1) lines.refund.push(`Pressing refund twice sent ${count} refunds to iyzico instead of 1.`);
      await notice(bought.token);
      const still = await opens(ayse);
      if (still) lines.refund.push(`${still} still opens after the refund.`);
    }
  } catch (e) {
    lines.bought.push(e.message);
  }
}
if (!sells.some((s) => s.stock === 1)) delete lines.twice;
if (sells.length) for (const [id, bad] of Object.entries(lines)) report(id, bad);

const failed = results.some((r) => !r.ok);
if (failed || !servePort) stop(failed ? 1 : 0);

// ---- 5. A copy to try by hand
try { process.kill(-worker.pid, "SIGKILL"); } catch {}
const copy = await start(join(temp, "try"));
if (copy.failed || !(await answers(copy.origin))) { report("serve", [copy.failed ?? tail(log)]); stop(1); }
await serve({ port: servePort, origin: copy.origin, services, ownerSecret: OWNER_SECRET });
report("serve", []);
