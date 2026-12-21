import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
const { assetManifest, connectGit, hasScopes, redirectRules, workerName } = await import("./cloudflare.ts");
const { gitTriggerUuid, saveGitTrigger } = await import("./visual.ts");

test("workerName turns a repo name into a valid Worker name", () => {
  assert.equal(workerName("My_Site.v2"), "my-site-v2");
  assert.equal(workerName("--x--"), "x");
  assert.equal(workerName("___"), "site");
  assert.equal(workerName("a".repeat(70)).length, 63);
});

test("assetManifest lists every file with wrangler's hash, minus the skipped ones", () => {
  const dir = mkdtempSync(join(tmpdir(), "gitupcms-assets-"));
  try {
    mkdirSync(join(dir, "en"));
    writeFileSync(join(dir, "index.html"), "<h1>Hi</h1>");
    writeFileSync(join(dir, "en", "index.html"), "<h1>Hi</h1>");
    writeFileSync(join(dir, "_redirects"), "/a /b 301");
    const m = assetManifest(dir, ["/_redirects"]);
    assert.deepEqual(Object.keys(m).sort(), ["/en/index.html", "/index.html"]);
    // sha256(base64("<h1>Hi</h1>") + "html"), first 32 hex chars.
    assert.equal(m["/index.html"].hash, "337ed087de5d5b2753ad3a2e8a3d81db");
    assert.equal(m["/en/index.html"].hash, m["/index.html"].hash);
    assert.equal(m["/index.html"].size, 11);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("redirectRules turns Astro's meta-refresh pages into HTTP redirects", () => {
  const dir = mkdtempSync(join(tmpdir(), "gitupcms-redirects-"));
  const page = (to: string) => `<!doctype html><title>Redirecting to: ${to}</title><meta http-equiv="refresh" content="2;url=${to}"><body><a href="${to}">x</a></body>`;
  try {
    mkdirSync(join(dir, "old"));
    mkdirSync(join(dir, "en"));
    writeFileSync(join(dir, "index.html"), page("/en/"));
    writeFileSync(join(dir, "old", "index.html"), page("/new/"));
    writeFileSync(join(dir, "en", "index.html"), "<!doctype html><title>Home</title><h1>Redirecting to: nowhere</h1>");
    assert.deepEqual(redirectRules(dir).sort(), ["/ /en/ 302", "/old /new/ 301", "/old/ /new/ 301"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("hasScopes requires every scope, comma-separated", () => {
  const required = ["workers-scripts.admin", "workers-ci.write"];
  assert.equal(hasScopes("offline_access,workers-scripts.admin,workers-ci.write", required), true);
  assert.equal(hasScopes("offline_access, workers-scripts.admin , workers-ci.write", required), true);
  assert.equal(hasScopes("offline_access,workers-scripts.admin", required), false);
  assert.equal(hasScopes("workers-ci.write", required), false);
  assert.equal(hasScopes(null, required), false);
  assert.equal(hasScopes(undefined, required), false);
});

const cfFetch = (handler: (url: string, method: string, body: any) => { status?: number; body: any } | Promise<never>) => {
  const real = globalThis.fetch;
  const calls: { url: string; method: string; body: any }[] = [];
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body });
    const out = await handler(url, method, body);
    return new Response(JSON.stringify(out.body), { status: out.status ?? 200, headers: { "content-type": "application/json" } });
  }) as any;
  return { calls, restore: () => (globalThis.fetch = real) };
};

const fakeSite = (owner: string, repo: string) => {
  const blobs: string[] = [];
  const octokit = {
    git: {
      getRef: async () => ({ data: { object: { sha: "head" } } }),
      getCommit: async () => ({ data: { tree: { sha: "tree0" } } }),
      createBlob: async ({ content }: { content: string }) => (blobs.push(content), { data: { sha: "blob" } }),
      createTree: async () => ({ data: { sha: "tree1" } }),
      createCommit: async () => ({ data: { sha: "commit1" } }),
      updateRef: async () => ({ data: {} }),
    },
  };
  return { site: { owner, repo, branch: "main", ownerId: "456", repoId: "123", tree: { entries: [] }, octokit } as any, blobs };
};

test("connectGit connects repo, Worker tag, build token and trigger, and commits wrangler.jsonc", async () => {
  const { site, blobs } = fakeSite("alice", "my-site");
  const mock = cfFetch((url, method) => {
    if (method === "PUT" && url.endsWith("/builds/repos/connections")) return { body: { success: true, result: { repo_connection_uuid: "conn-1" } } };
    if (method === "GET" && url.endsWith("/workers/scripts")) return { body: { success: true, result: [{ id: "my-site", tag: "tag-9" }] } };
    if (method === "GET" && url.endsWith("/builds/tokens")) return { body: { success: true, result: [{ build_token_uuid: "btok-1" }] } };
    if (method === "POST" && url.endsWith("/builds/triggers")) return { body: { success: true, result: { trigger_uuid: "trig-1" } } };
    throw new Error(`unexpected ${method} ${url}`);
  });
  try {
    const res = await connectGit("secret-token", "acc-1", site, "my-site");
    assert.equal(res.ok, true);
    assert.deepEqual(res.steps.map((s) => [s.step, s.ok]), [
      ["wrangler", true],
      ["connection", true],
      ["worker", true],
      ["token", true],
      ["trigger", true],
    ]);
    const wrangler = JSON.parse(Buffer.from(blobs[0], "base64").toString("utf8"));
    assert.equal(wrangler.name, "my-site");
    assert.match(wrangler.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(wrangler.assets, { directory: "./dist", html_handling: "auto-trailing-slash", not_found_handling: "404-page" });
    const conn = mock.calls.find((c) => c.url.endsWith("/builds/repos/connections"))!;
    assert.deepEqual(conn.body, { provider_account_id: "456", provider_account_name: "alice", provider_type: "github", repo_id: "123", repo_name: "my-site" });
    const trigger = mock.calls.find((c) => c.url.endsWith("/builds/triggers"))!;
    assert.deepEqual(trigger.body, {
      trigger_name: "Production",
      branch_includes: ["main"],
      branch_excludes: [],
      path_includes: ["*"],
      path_excludes: [],
      build_command: "npm install && npm run build",
      deploy_command: "npx wrangler deploy",
      root_directory: "/",
      external_script_id: "tag-9",
      repo_connection_uuid: "conn-1",
      build_token_uuid: "btok-1",
    });
    assert.equal(gitTriggerUuid(site), "trig-1");
    assert.equal(JSON.stringify(res).includes("secret-token"), false);
    assert.equal(JSON.stringify(res).includes("acc-1"), false);
  } finally {
    mock.restore();
  }
});

test("connectGit classifies a missing Cloudflare GitHub app and keeps the raw message", async () => {
  const { site } = fakeSite("bob", "no-app");
  const mock = cfFetch(() => ({ status: 403, body: { success: false, errors: [{ code: 10000, message: "GitHub App is not installed on this account" }] } }));
  try {
    const res = await connectGit("secret-token", "acc-1", site, "no-app");
    assert.equal(res.ok, false);
    assert.equal(res.reason, "githubApp");
    assert.match(res.detail ?? "", /10000: GitHub App is not installed/);
    assert.equal(res.steps.at(-1)?.step, "connection");
    assert.equal(res.steps.at(-1)?.ok, false);
  } finally {
    mock.restore();
  }
});

test("connectGit skips trigger creation when git_trigger_uuid is already saved", async () => {
  const { site } = fakeSite("carol", "connected");
  saveGitTrigger(site, "trig-existing");
  const mock = cfFetch((url, method) => {
    if (method === "PUT" && url.endsWith("/builds/repos/connections")) return { body: { success: true, result: { repo_connection_uuid: "conn-2" } } };
    if (method === "GET" && url.endsWith("/workers/scripts")) return { body: { success: true, result: [{ id: "connected", tag: "tag-2" }] } };
    if (method === "GET" && url.endsWith("/builds/tokens")) return { body: { success: true, result: [{ build_token_uuid: "btok-2" }] } };
    throw new Error(`unexpected ${method} ${url}`);
  });
  try {
    const res = await connectGit("secret-token", "acc-1", site, "connected");
    assert.equal(res.ok, true);
    assert.equal(res.triggerUuid, "trig-existing");
    assert.equal(mock.calls.some((c) => c.url.endsWith("/builds/triggers")), false);
    assert.equal(res.steps.find((s) => s.step === "trigger")?.ok, true);
  } finally {
    mock.restore();
  }
});
