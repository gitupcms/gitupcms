import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
const { addPackageManager, assetManifest, buildLogTail, buildState, connectGit, hasScopes, latestBuild, PNPM_VERSION, redirectRules, workerBuildStatus, workerName } = await import("./cloudflare.ts");
const { PNPM_ENV_LOCK } = await import("./pnpmEnvLock.ts");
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
      build_command: "npm run build",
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

test("addPackageManager adds pnpm to package.json without reformatting", () => {
  const input = '{\n  "name": "site",\n  "version": "1.0.0"\n}\n';
  const out = addPackageManager(input)!;
  assert.equal(out, `{\n  "packageManager": "pnpm@${PNPM_VERSION}",\n  "name": "site",\n  "version": "1.0.0"\n}\n`);
  assert.equal(JSON.parse(out).packageManager, "pnpm@12.26.0");
  assert.equal(out.endsWith("}\n"), true);
  assert.equal(addPackageManager(out), null);
  assert.equal(addPackageManager('{"name":"site"}\n'), `{\n  "packageManager": "pnpm@${PNPM_VERSION}","name":"site"}\n`);
  assert.equal(addPackageManager("{not json"), null);
  assert.equal(addPackageManager("[]"), null);
  assert.equal(addPackageManager("null"), null);
});

const fakeSiteWithFiles = (owner: string, repo: string, files: Record<string, string>) => {
  const { site, blobs } = fakeSite(owner, repo);
  site.tree.entries = Object.entries(files).map(([path, text], i) => ({ path, type: "blob", sha: `${repo}-${i}-${path}-${Buffer.from(text).toString("base64")}` }));
  site.octokit.graphql = async (query: string) => {
    const repository: Record<string, unknown> = {};
    for (const match of query.matchAll(/b(\d+): object\(oid: "([^"]+)"\)/g)) {
      const entry = site.tree.entries.find((e: any) => e.sha === match[2]);
      repository[`b${match[1]}`] = { text: entry ? files[entry.path] : undefined, isBinary: false };
    }
    return { repository };
  };
  return { site, blobs };
};

const connectMock = () =>
  cfFetch((url, method) => {
    if (method === "PUT" && url.endsWith("/builds/repos/connections")) return { body: { success: true, result: { repo_connection_uuid: "conn-1" } } };
    if (method === "GET" && url.endsWith("/workers/scripts")) return { body: { success: true, result: [{ id: "site", tag: "tag-1" }] } };
    if (method === "GET" && url.endsWith("/builds/tokens")) return { body: { success: true, result: [{ build_token_uuid: "btok-1" }] } };
    if (method === "POST" && url.endsWith("/builds/triggers")) return { body: { success: true, result: { trigger_uuid: "trig-1" } } };
    if (method === "PATCH" && url.includes("/builds/triggers/")) return { body: { success: true, result: {} } };
    throw new Error(`unexpected ${method} ${url}`);
  });

test("connectGit commits packageManager with wrangler.jsonc for pnpm-only sites", async () => {
  const { site, blobs } = fakeSiteWithFiles("dave", "site", {
    "package.json": '{\n  "name": "site"\n}\n',
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
  });
  const mock = connectMock();
  try {
    const res = await connectGit("secret-token", "acc-1", site, "site");
    assert.equal(res.ok, true);
    assert.equal(blobs.length, 3);
    const pkg = JSON.parse(Buffer.from(blobs[1], "base64").toString("utf8"));
    assert.equal(pkg.packageManager, "pnpm@12.26.0");
    assert.equal(Buffer.from(blobs[2], "base64").toString("utf8"), PNPM_ENV_LOCK + "lockfileVersion: '9.0'\n");
  } finally {
    mock.restore();
  }
});

test("connectGit commits package.json and the env lock when wrangler.jsonc already exists", async () => {
  const { site, blobs } = fakeSiteWithFiles("frank", "site", {
    "package.json": '{\n  "name": "site"\n}\n',
    "wrangler.jsonc": '{ "name": "site" }\n',
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
  });
  const mock = connectMock();
  try {
    const res = await connectGit("secret-token", "acc-1", site, "site");
    assert.equal(res.ok, true);
    assert.equal(blobs.length, 2);
    const pkg = JSON.parse(Buffer.from(blobs[0], "base64").toString("utf8"));
    assert.equal(pkg.packageManager, `pnpm@${PNPM_VERSION}`);
    assert.equal(Buffer.from(blobs[1], "base64").toString("utf8"), PNPM_ENV_LOCK + "lockfileVersion: '9.0'\n");
  } finally {
    mock.restore();
  }
});

test("connectGit commits only pnpm-lock.yaml when packageManager exists but the lockfile lacks the env document", async () => {
  const { site, blobs } = fakeSiteWithFiles("hal", "site", {
    "package.json": `{\n  "name": "site",\n  "packageManager": "pnpm@${PNPM_VERSION}"\n}\n`,
    "wrangler.jsonc": '{ "name": "site" }\n',
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
  });
  const mock = connectMock();
  try {
    const res = await connectGit("secret-token", "acc-1", site, "site");
    assert.equal(res.ok, true);
    assert.equal(blobs.length, 1);
    assert.equal(Buffer.from(blobs[0], "base64").toString("utf8"), PNPM_ENV_LOCK + "lockfileVersion: '9.0'\n");
  } finally {
    mock.restore();
  }
});

test("connectGit makes no commit when wrangler.jsonc, packageManager and the env lock all exist", async () => {
  const { site, blobs } = fakeSiteWithFiles("gina", "site", {
    "package.json": `{\n  "name": "site",\n  "packageManager": "pnpm@${PNPM_VERSION}"\n}\n`,
    "wrangler.jsonc": '{ "name": "site" }\n',
    "pnpm-lock.yaml": PNPM_ENV_LOCK + "lockfileVersion: '9.0'\n",
  });
  let commits = 0;
  const original = site.octokit.git.createCommit;
  site.octokit.git.createCommit = async (...args: any[]) => (commits++, original(...args));
  const mock = connectMock();
  try {
    const res = await connectGit("secret-token", "acc-1", site, "site");
    assert.equal(res.ok, true);
    assert.equal(blobs.length, 0);
    assert.equal(commits, 0);
  } finally {
    mock.restore();
  }
});

test("connectGit leaves package.json alone when another lockfile or packageManager exists", async () => {
  const cases: Record<string, string>[] = [
    { "package.json": '{\n  "name": "site"\n}\n', "pnpm-lock.yaml": "x", "yarn.lock": "x" },
    { "package.json": '{\n  "name": "site"\n}\n', "pnpm-lock.yaml": "x", "package-lock.json": "x" },
    { "package.json": '{\n  "name": "site"\n}\n' },
    { "package.json": `{\n  "name": "site",\n  "packageManager": "pnpm@${PNPM_VERSION}"\n}\n`, "pnpm-lock.yaml": PNPM_ENV_LOCK + "lockfileVersion: '9.0'\n" },
    { "package.json": "{broken", "pnpm-lock.yaml": "x" },
  ];
  for (const files of cases) {
    const { site, blobs } = fakeSiteWithFiles("erin", "site", files);
    const mock = connectMock();
    try {
      const res = await connectGit("secret-token", "acc-1", site, "site");
      assert.equal(res.ok, true);
      assert.equal(blobs.length, 1);
    } finally {
      mock.restore();
    }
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
    if (method === "PATCH" && url.endsWith("/builds/triggers/trig-existing")) return { body: { success: true, result: {} } };
    throw new Error(`unexpected ${method} ${url}`);
  });
  try {
    const res = await connectGit("secret-token", "acc-1", site, "connected");
    assert.equal(res.ok, true);
    assert.equal(res.triggerUuid, "trig-existing");
    assert.equal(mock.calls.some((c) => c.url.endsWith("/builds/triggers")), false);
    const patch = mock.calls.find((c) => c.url.endsWith("/builds/triggers/trig-existing"))!;
    assert.equal(patch.method, "PATCH");
    assert.deepEqual(patch.body, { build_command: "npm run build", deploy_command: "npx wrangler deploy" });
    assert.equal(res.steps.find((s) => s.step === "trigger")?.ok, true);
  } finally {
    mock.restore();
  }
});


test("buildState maps Cloudflare status/outcome, unknown values as running", () => {
  assert.equal(buildState("success"), "success");
  assert.equal(buildState("succeeded"), "success");
  assert.equal(buildState(undefined, "deployed"), "success");
  assert.equal(buildState("failed"), "failed");
  assert.equal(buildState("failure"), "failed");
  assert.equal(buildState("error"), "failed");
  assert.equal(buildState("cancelled"), "failed");
  assert.equal(buildState("running"), "running");
  assert.equal(buildState("queued"), "running");
  assert.equal(buildState(null, undefined), "running");
});

test("buildLogTail normalizes array/object/text, redacts secrets and keeps the last 3000 chars", () => {
  assert.equal(buildLogTail("plain"), "plain");
  assert.equal(buildLogTail(["a", { message: "b" }, { lines: ["c"] }]), "a\nb\nc");
  assert.equal(buildLogTail({ lines: ["x", "y"] }), "x\ny");
  assert.equal(buildLogTail({ message: "boom" }), "boom");
  assert.equal(buildLogTail({ result: { lines: ["r1", "r2"] } }), "r1\nr2");
  const tail = buildLogTail("x".repeat(4000) + "END");
  assert.equal(tail.length, 3000);
  assert.equal(tail.endsWith("END"), true);
  assert.equal(buildLogTail("token=secret-token acc=acc-1", ["secret-token", "acc-1"]), "token=[redacted] acc=[redacted]");
});

test("latestBuild picks the newest build and fetches its log tail on failure", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    if (url.endsWith("/builds/workers/tag-1/builds"))
      return Response.json({
        success: true,
        result: [
          { build_uuid: "old", status: "success", created_on: "2026-01-01T00:00:00Z" },
          { build_uuid: "new", build_outcome: "failed", created_on: "2026-01-02T00:00:00Z" },
        ],
      });
    if (url.endsWith("/builds/builds/new/logs")) return new Response("line1\nsecret-token acc-1 fail", { status: 200 });
    throw new Error(`unexpected ${url}`);
  }) as any;
  try {
    const build = await latestBuild("secret-token", "acc-1", "tag-1");
    assert.equal(build?.uuid, "new");
    assert.equal(build?.state, "failed");
    assert.equal(build?.at, "2026-01-02T00:00:00Z");
    assert.match(build?.log ?? "", /line1/);
    assert.equal(build?.log?.includes("secret-token"), false);
    assert.equal(build?.log?.includes("acc-1"), false);
  } finally {
    globalThis.fetch = real;
  }
});

test("workerBuildStatus requires editor access", async () => {
  const site = { canEdit: false, repo: "site", t: (k: string) => k };
  await assert.rejects(() => workerBuildStatus(site, "secret-token"), (e: any) => e.status === 403 && e.message === "site.err.readOnly");
  assert.deepEqual(await workerBuildStatus({ ...site, canEdit: true }, null), { state: "none" });
});

test("workerBuildStatus reports the Worker tag build state without leaking secrets", async () => {
  const mock = cfFetch((url) => {
    if (url.endsWith("/accounts")) return { body: { success: true, result: [{ id: "acc-1" }] } };
    if (url.endsWith("/accounts/acc-1/workers/scripts")) return { body: { success: true, result: [{ id: "site", tag: "tag-9" }] } };
    if (url.endsWith("/builds/workers/tag-9/builds")) return { body: { success: true, result: [{ uuid: "b1", status: "success", createdOn: "2026-01-03T00:00:00Z" }] } };
    throw new Error(`unexpected ${url}`);
  });
  try {
    const res = await workerBuildStatus({ canEdit: true, repo: "site", t: (k: string) => k }, "secret-token");
    assert.deepEqual(res, { state: "success", at: "2026-01-03T00:00:00Z" });
    assert.equal(JSON.stringify(res).includes("secret-token"), false);
    assert.equal(JSON.stringify(res).includes("acc-1"), false);
  } finally {
    mock.restore();
  }
});
