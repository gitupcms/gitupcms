import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
const { createOctokit } = await import("./github.ts");

// GitHub stand-in: 304 whenever the request carries the ETag it handed out.
const fakeGitHub = () => {
  const seen: (string | null)[] = [];
  const fetch = async (_url: string, init: { headers: Record<string, string> }) => {
    const match = init.headers["if-none-match"] ?? null;
    seen.push(match);
    if (match === '"v1"') return new Response(null, { status: 304, headers: { etag: '"v1"' } });
    return new Response("file body", { status: 200, headers: { etag: '"v1"', "content-type": "text/plain" } });
  };
  return { fetch, seen };
};

test("createOctokit: a streamed answer is not ETag-cached, so every read has a body", async () => {
  const gh = fakeGitHub();
  const octokit = createOctokit("token-stream");
  const read = () => octokit.request("GET /repos/{owner}/{repo}/contents/{path}", { owner: "o", repo: "r", path: "a.png", request: { fetch: gh.fetch, parseSuccessResponseBody: false } });
  for (let i = 0; i < 2; i++) assert.equal(await new Response((await read()).data as any).text(), "file body");
  assert.deepEqual(gh.seen, [null, null]);
});

test("createOctokit: a parsed answer is served from the cache on 304", async () => {
  const gh = fakeGitHub();
  const octokit = createOctokit("token-parsed");
  const read = () => octokit.request("GET /repos/{owner}/{repo}/contents/{path}", { owner: "o", repo: "r", path: "a.txt", request: { fetch: gh.fetch } });
  assert.equal((await read()).data, "file body");
  assert.equal((await read()).data, "file body");
  assert.deepEqual(gh.seen, [null, '"v1"']);
});
