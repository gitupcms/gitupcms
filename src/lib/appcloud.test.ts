import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
process.env.BETTER_AUTH_SECRET = "test-secret-test-secret-test-secret-123";
process.env.PREVIEW_HOST = "https://*.preview.example.com";
const cf = await import("./cloudflare.ts");
const secrets = await import("./appsecrets.ts");
const { appFiles, missingImports } = await import("./appai.ts");
const { needsCheck, passedSupport } = await import("./appcheck.ts");
const { ownCookie, siteCookies } = await import("./previewproxy.ts");
const { db } = await import("./db.ts");

const site = { owner: "O", repo: "r", branch: "main" };
const t = ((key: string) => key) as any;

/** Answers Cloudflare calls from `routes` ("METHOD path-part") and records them. */
const cloudflare = async <T>(routes: Record<string, (body: any) => unknown>, run: () => Promise<T>) => {
  const calls: { method: string; path: string; body: any }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: any, init: any = {}) => {
    const path = String(input).replace("https://api.cloudflare.com/client/v4", "");
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
    calls.push({ method, path, body });
    const hit = Object.entries(routes).find(([r]) => method === r.split(" ")[0] && (r.endsWith(" /accounts") ? path === "/accounts" : path.includes(r.split(" ")[1])));
    try {
      if (!hit) throw new Error(`no route ${method} ${path}`);
      return Response.json({ success: true, result: hit[1](body) });
    } catch (e: any) {
      return Response.json({ success: false, errors: [{ message: e.message }] }, { status: 400 });
    }
  }) as typeof fetch;
  try {
    return { result: await run(), calls };
  } finally {
    globalThis.fetch = real;
  }
};

test("the first run makes the database and runs every migration once, in one request each", async () => {
  const { result, calls } = await cloudflare(
    {
      "GET /accounts/a/d1/database": () => [{ uuid: "other", name: "site-db-old" }],
      "POST /d1/database/new/query": (b) => [{ results: b.sql.startsWith("SELECT") ? [{ name: "0001_kit.sql" }] : [] }],
      "POST /accounts/a/d1/database": () => ({ uuid: "new" }),
      "GET /accounts": () => [{ id: "a" }],
    },
    () => cf.prepareApp("token", "site", (applied) => [{ name: "0001_kit.sql", sql: "x" }, { name: "0002_a's.sql", sql: "CREATE TABLE a (b)" }].filter((m) => !applied.includes(m.name))),
  );
  assert.deepEqual(result, { account: "a", database: "new", bucket: null }, "no R2 is not an error");
  const sql = calls.filter((c) => c.path.endsWith("/query")).map((c) => c.body.sql);
  assert.equal(sql.length, 3);
  assert.equal(sql[2], "CREATE TABLE a (b);\nINSERT INTO d1_migrations (name) VALUES ('0002_a''s.sql');");
});

test("a migration that fails stops the publish with its name", async () => {
  await cloudflare(
    {
      "GET /d1/database": () => [{ uuid: "u", name: "site-db" }],
      "POST /query": (b) => { if (/BROKEN/.test(b.sql)) throw new Error("syntax error"); return [{ results: [] }]; },
      "GET /r2/buckets/site-files": () => ({}),
      "GET /accounts": () => [{ id: "a" }],
    },
    () => assert.rejects(cf.prepareApp("token", "site", () => [{ name: "0002_x.sql", sql: "BROKEN" }]), /0002_x\.sql: Cloudflare: syntax error/),
  );
});

test("an app is uploaded with its modules and bindings; a static site still refuses server output", async () => {
  const dist = mkdtempSync(join(tmpdir(), "gc-dist-"));
  mkdirSync(join(dist, "client"));
  mkdirSync(join(dist, "server/chunks"), { recursive: true });
  mkdirSync(join(dist, "server/.prerender"));
  writeFileSync(join(dist, "client/index.html"), "<h1>Hi</h1>");
  writeFileSync(join(dist, "server/entry.mjs"), "export default {}");
  writeFileSync(join(dist, "server/chunks/a.mjs"), "");
  writeFileSync(join(dist, "server/.prerender/entry.mjs"), "");
  writeFileSync(join(dist, "server/wrangler.json"), JSON.stringify({ compatibility_date: "2026-09-23", compatibility_flags: ["nodejs_compat"], vars: { X: "1" } }));
  assert.deepEqual(cf.workerModules(join(dist, "server")).sort(), ["chunks/a.mjs", "entry.mjs"]);
  await assert.rejects(cf.deployToWorkers("t", dist, "site", () => {}));
  const { result, calls } = await cloudflare(
    {
      "GET /workers/subdomain": () => ({ subdomain: "me" }),
      "POST /assets-upload-session": () => ({ jwt: "j", buckets: [] }),
      "PUT /workers/scripts/site": () => ({}),
      "POST /scripts/site/subdomain": () => ({}),
      "GET /workers/scripts": () => [],
      "GET /accounts": () => [{ id: "a" }],
    },
    () => cf.deployToWorkers("t", dist, "site", () => {}, [{ type: "d1", name: "DB", id: "u" }]),
  );
  assert.equal(result, "https://site.me.workers.dev");
  assert.deepEqual(Object.keys(calls.find((c) => c.path.includes("assets-upload"))!.body.manifest), ["/index.html"], "server code is never a public file");
  const form = calls.find((c) => c.method === "PUT")!.body as FormData;
  const metadata = JSON.parse(await (form.get("metadata") as Blob).text());
  assert.equal(metadata.main_module, "entry.mjs");
  assert.deepEqual(metadata.compatibility_flags, ["nodejs_compat"]);
  assert.deepEqual(metadata.bindings, [{ type: "assets", name: "ASSETS" }, { type: "d1", name: "DB", id: "u" }]);
  assert.ok(form.has("chunks/a.mjs") && !form.has("worker.js"));
});

test("keys are stored encrypted, shown as a hint, and handed to the Worker", () => {
  secrets.saveSecret(site, "IYZICO_SECRET_KEY", "sandbox-verysecret-1234");
  secrets.saveSecret(site, "MAIL_FROM", "Site <a@b.co>");
  assert.deepEqual(secrets.secretHints(site), { IYZICO_SECRET_KEY: "••••1234", MAIL_FROM: "Site <a@b.co>" });
  assert.ok(!JSON.stringify(db.prepare("SELECT * FROM app_secret").all()).includes("verysecret"));
  const all = secrets.workerSecrets(site, "https://panel.example.com");
  assert.equal(all.IYZICO_SECRET_KEY, "sandbox-verysecret-1234");
  assert.notEqual(all.AUTH_SECRET, all.OWNER_SECRET);
  assert.equal(all.OWNER_SECRET, secrets.workerSecrets({ owner: "o", repo: "R" }, "x").OWNER_SECRET, "the same site, however it is written");
  assert.notEqual(all.OWNER_SECRET, secrets.workerSecrets({ owner: "o", repo: "r2" }, "x").OWNER_SECRET);
  assert.equal(secrets.isSecret("BETTER_AUTH_SECRET"), false);
});

test("an owner link is for one page of this site and one minute", () => {
  const url = new URL(secrets.ownerUrl(site, "https://s.workers.dev", "/yonetim/siparisler/", 1_000_000));
  assert.equal(url.pathname, "/yonetim/siparisler/");
  assert.match(url.searchParams.get("gitupcms_owner")!, /^1060\.[0-9a-f]{64}$/);
  assert.throws(() => secrets.ownerUrl(site, "https://s.workers.dev", "//evil.com/"));
});

test("the AI's files: recipe first, edits on top, kit files and used migrations refused", async () => {
  const now: Record<string, string> = { "src/pages/a.astro": "<p>one</p>" };
  const { files, errors } = await appFiles(
    {
      recipe: "courses",
      skip: ["src/pages/yonetim/ogrenciler.csv.ts"],
      edits: [
        { path: "src/pages/a.astro", search: "one", replace: "two" },
        { path: "src/server/seed.sql", search: "Laptop Bakımı", replace: "Excel" },
        { path: "src/server/kit/orders.ts", search: "", replace: "x" },
        { path: "package.json", search: "", replace: "{}" },
        { path: "src/server/migrations/0002_courses.sql", search: "", replace: "DROP TABLE course" },
      ],
    },
    async (p) => now[p] ?? null,
    (p) => p.endsWith("0002_courses.sql"),
    t,
  );
  assert.equal(files.get("src/pages/a.astro")!.content, "<p>two</p>");
  assert.match(files.get("src/server/seed.sql")!.content, /Excel: Evde/);
  assert.equal(files.get("src/server/seed.sql")!.edits.length, 2, "the recipe's file and the edit, so later changes can layer on it");
  assert.ok(files.has("src/pages/kurslar/index.astro") && !files.has("src/pages/yonetim/ogrenciler.csv.ts"));
  assert.equal(errors.length, 3);
  assert.ok(!files.has("src/server/kit/orders.ts") && !files.has("package.json"));
  assert.match(files.get("src/server/migrations/0002_courses.sql")!.content, /CREATE TABLE course/);
});

test("app code can't be published without a pass; content and sites without an app can", () => {
  const app = { ...site, sha: (p: string) => (p === "src/server/app.json" ? "1" : undefined), tree: { entries: [] }, t } as any;
  const plain = { ...app, sha: () => undefined } as any;
  assert.equal(needsCheck(app, [{ path: "src/pages/a.astro" }]), true);
  assert.equal(needsCheck(app, [{ path: "src/content/a.md" }]), false);
  assert.equal(needsCheck(plain, [{ path: "src/pages/a.astro" }]), false);
  assert.equal(needsCheck(plain, [{ path: "src/server/app.json" }]), true);
  assert.throws(() => passedSupport(app, [{ path: "src/pages/a.astro", content: "eA==" }]));
});

test("a test copy's cookies stay on its own subdomain and ours never reach it", () => {
  assert.equal(ownCookie("a=1; Path=/; Domain=.example.com; HttpOnly"), "a=1; Path=/; HttpOnly");
  assert.equal(ownCookie("gitupcms_preview=x; Path=/"), null);
  assert.equal(siteCookies("gitupcms_preview=secret; gc_owner=1; better-auth.session_token=2"), "gc_owner=1; better-auth.session_token=2");
  assert.equal(siteCookies(undefined), "");
});

test("an import of a file nobody wrote is found before the build", () => {
  const files = new Map([["src/pages/a.astro", { content: `---\nimport P from "@/server/app/Panel.astro";\nimport { b } from "@/server/app/b";\nimport { Button } from "@/ui/button";\nimport "@/styles/globals.css";\nimport x from "astro";\n---` }]]);
  const has = new Set(["src/server/app/b.ts", "src/ui/button/index.ts"]);
  assert.deepEqual(missingImports(files, (p) => has.has(p)).map((m) => /"(@[^"]+)"/.exec(m)![1]), ["@/server/app/Panel.astro"]);
});

test("only the example's files the AI takes are added", async () => {
  const { files } = await appFiles({ recipe: "courses", take: ["src/pages/cikis.ts", "src/server/app/Panel.astro"], edits: [] }, async () => null, () => false, t);
  assert.deepEqual([...files.keys()].sort(), ["src/pages/cikis.ts", "src/server/app/Panel.astro"]);
});
