import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as app from "./app.ts";

const CONFIG = `import { defineConfig } from "astro/config";
import icon from "astro-icon";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://example.com",
  output: "static",
  integrations: [sitemap(), icon()],
});
`;

test("the kit's files are known and can't be edited; the app's own files can", () => {
  assert.ok(app.kitFiles().has("server/kit/orders.ts"));
  for (const p of ["src/middleware.ts", "src/middleware/index.ts", "src/server/kit/orders.ts", "src/server/kit/new.ts", "src/pages/odeme/donus.ts", "src/server/migrations/0001_kit.sql"]) assert.equal(app.isKitFile(p), true, p);
  for (const p of ["src/server/app.json", "src/server/app/courses.ts", "src/pages/kurslar/index.astro", "src/server/migrations/0002_courses.sql"]) assert.equal(app.isKitFile(p), false, p);
});

test("code needs the checks, content does not", () => {
  for (const p of ["src/pages/a.astro", "src/server/app/x.ts", "src/server/migrations/0002_a.sql", "src/server/app.json", "a.mjs", "a.tsx"]) assert.equal(app.isCode(p), true, p);
  for (const p of ["src/content/blog/a.md", "src/content/site.json", "src/styles/globals.css", "public/images/a.png"]) assert.equal(app.isCode(p), false, p);
});

test("a pass counts only for the checked code on the same base", () => {
  const base = [{ path: "src/pages/a.astro", sha: "1" }, { path: "package.json", sha: "2" }, { path: "src/content/a.md", sha: "3" }];
  const change = [{ path: "src/pages/b.astro", content: "x" }];
  const hash = app.codeHash(base, change);
  assert.equal(app.codeHash([...base].reverse(), change), hash);
  assert.equal(app.codeHash(base.map((e) => (e.path.endsWith(".md") ? { ...e, sha: "9" } : e)), [...change, { path: "src/content/b.md", content: "y" }]), hash, "content does not matter");
  assert.notEqual(app.codeHash(base, [{ path: "src/pages/b.astro", content: "X" }]), hash);
  assert.notEqual(app.codeHash(base, []), hash);
  assert.notEqual(app.codeHash(base.map((e) => (e.path === "package.json" ? { ...e, sha: "9" } : e)), change), hash);
  assert.notEqual(app.codeHash([{ ...base[0], sha: "9" }, base[1]], change), hash);
});

test("package.json gets what an app needs, once, and Astro 7.4 or newer", () => {
  const next = app.appPackages(JSON.stringify({ name: "x", dependencies: { astro: "^7.0.2", zod: "1" }, scripts: { build: "astro build" } }));
  const json = JSON.parse(next);
  assert.equal(json.dependencies.astro, "^7.5.2");
  assert.ok(json.dependencies["@astrojs/cloudflare"] && json.dependencies["better-auth"] && json.dependencies.wrangler && json.dependencies.zod === "1");
  assert.equal(json.scripts.build, "astro build");
  assert.equal(app.appPackages(next), next);
  assert.equal(JSON.parse(app.appPackages('{"dependencies":{"astro":"^7.6.0"}}')).dependencies.astro, "^7.6.0");
  assert.throws(() => app.appPackages('{"dependencies":{"astro":"^6.4.0"}}'));
  assert.throws(() => app.appPackages('{"dependencies":{}}'));
});

test("astro.config gets the adapter once, and an unusual one is refused instead of broken", () => {
  const next = app.appAstroConfig(CONFIG);
  assert.match(next, /adapter: cloudflare\(/);
  assert.match(next, /checkOrigin: false/);
  assert.match(next, /icon\(\{ include: usedIcons\(\) \}\)/);
  assert.match(next, /site: "https:\/\/example.com"/);
  assert.equal(app.appAstroConfig(next), next);
  const file = join(mkdtempSync(join(tmpdir(), "gc-")), "a.mjs");
  writeFileSync(file, next);
  execFileSync(process.execPath, ["--check", file]);
  assert.doesNotMatch(app.appAstroConfig(CONFIG.replace('import icon from "astro-icon";', "")), /usedIcons/);
  for (const bad of ["export default {}", CONFIG.replace("  output:", "  adapter: node(),\n  output:"), CONFIG.replace('"static"', '"server"'), CONFIG.replace("  output:", "  security: { csp: true },\n  output:")]) assert.throws(() => app.appAstroConfig(bad));
});

test("wrangler.jsonc names the site's own database and leaves R2 out when it is off", () => {
  const draft = JSON.parse(app.appWrangler("my-site"));
  assert.deepEqual([draft.name, draft.d1_databases[0].database_id, draft.r2_buckets[0].bucket_name], ["my-site", "local", "my-site-files"]);
  assert.ok(draft.compatibility_flags.includes("assets_navigation_has_no_effect"), "a browser must reach server pages");
  const live = JSON.parse(app.appWrangler("my-site", { database: "uuid", bucket: null }));
  assert.equal(live.d1_databases[0].database_id, "uuid");
  assert.equal("r2_buckets" in live, false);
});

test("only migrations that did not run yet are run, in order; the sample data never is", () => {
  const files = new Map([["src/server/migrations/0003_b.sql", "b"], ["src/server/migrations/0001_kit.sql", "k"], ["src/server/migrations/0002_a.sql", "a"], ["src/server/seed.sql", "s"], ["src/server/app.json", "{}"]]);
  assert.deepEqual(app.pendingMigrations(files, ["0001_kit.sql"]).map((m) => m.name), ["0002_a.sql", "0003_b.sql"]);
  assert.deepEqual(app.pendingMigrations(files, ["0001_kit.sql", "0002_a.sql", "0003_b.sql"]), []);
});

test("app.json is read without trusting it", () => {
  assert.deepEqual(app.appInfo("{ not json"), { routes: [], panel: [] });
  const info = app.appInfo(JSON.stringify({ routes: [{ path: "/a", access: "owner" }, { path: "/b", access: "all" }, { path: "//evil.com", access: "public" }, null], panel: [{ path: "/a/", label: "A" }, { path: "https://evil.com", label: "x" }] }));
  assert.deepEqual(info.routes, [{ path: "/a", access: "owner" }, { path: "/b", access: "?" }]);
  assert.deepEqual(info.panel, [{ path: "/a/", label: "A" }]);
  assert.deepEqual(app.newTables('CREATE TABLE course (a);\ncreate table if not exists "lesson" (b);'), ["course", "lesson"]);
});

test("every recipe declares the server pages it has", () => {
  for (const recipe of app.recipes()) {
    const routes = app.appInfo(recipe.files.get("src/server/app.json")).routes.map((r) => r.path);
    for (const [path, text] of recipe.files) {
      if (!path.startsWith("src/pages/") || !/prerender = false/.test(text)) continue;
      const route = path.slice("src/pages".length).replace(/\.(astro|ts)$/, "").replace(/\/index$/, "");
      assert.ok(routes.includes(route), `${recipe.name}: ${route}`);
    }
    assert.ok([...recipe.files.keys()].every((p) => !app.isKitFile(p)));
    assert.ok(recipe.about.length > 20);
  }
  assert.match(app.guide(), /app\.json/);
  assert.ok(readFileSync(join(app.APP_KIT, "check.mjs"), "utf8").includes("services.mjs"));
});

test("every check the runner prints has words for passed and failed", () => {
  const runner = readFileSync(join(app.APP_KIT, "check.mjs"), "utf8");
  const en = readFileSync(new URL("./i18n/en.ts", import.meta.url), "utf8");
  const ids = new Set([...[...runner.matchAll(/report\("([\w-]+)"/g)].map((m) => m[1]), ...(/const lines = \{([^}]*)\}/.exec(runner)?.[1].match(/[\w-]+(?="?:)/g) ?? [])]);
  assert.ok(ids.size > 14);
  for (const id of ids) assert.ok(en.includes(`"app.check.${id}"`) && en.includes(`"app.checkBad.${id}"`), id);
});
