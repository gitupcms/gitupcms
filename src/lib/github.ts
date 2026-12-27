/**
 * GitHub reads and writes. Reads use one recursive tree call plus batched
 * GraphQL blob reads, with blob text cached in SQLite by sha. GETs are conditional (ETag), so an
 * unchanged answer costs no rate limit.
 */

import { createHash } from "node:crypto";
import { Octokit } from "@octokit/rest";
import { db } from "./db.ts";
import type { TreeEntry } from "./detect";

// Last answer and ETag of each GET, per token: GitHub does not count a 304 against the rate limit.
const MAX_ETAGS = 500;
const etags = new Map<string, { etag: string; response: any }>();

export const createOctokit = (token: string) => {
  const octokit = new Octokit({
    auth: token,
    userAgent: "gitupcms",
    // The signed-in end-to-end tests run against a stand-in for GitHub (e2e/local).
    baseUrl: process.env.GITHUB_API_URL || undefined,
    // Octokit logs every non-2xx as an error; a 304 is the ETag cache working.
    log: { debug: () => {}, info: () => {}, warn: console.warn, error: (message: string, ...rest: unknown[]) => / - 304 with id /.test(message) || console.error(message, ...rest) },
  });
  // Answers differ per token (private repos, permissions), so the key holds a hash of it, never the token.
  const who = createHash("sha256").update(token).digest("hex").slice(0, 16);
  // GitHub sometimes answers 500/502/503/504 for a moment: retry reads (GETs and GraphQL queries) twice.
  // Writes aren't retried, a repeat could commit twice.
  octokit.hook.wrap("request", async (request, options) => {
    const read = options.method === "GET" || (options.url === "/graphql" && !/^\s*mutation\b/.test(String(options.query ?? "")));
    // A streamed (unparsed) body can be read once, so a cached copy would be empty on a 304.
    const key = options.method === "GET" && options.request?.parseSuccessResponseBody !== false ? `${who} ${octokit.request.endpoint.parse(options).url}` : null;
    const cached = key ? etags.get(key) : undefined;
    if (cached) options.headers = { ...options.headers, "if-none-match": cached.etag };
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await request(options);
        const etag = response.headers.etag;
        if (key && etag) {
          etags.delete(key);
          etags.set(key, { etag, response });
          if (etags.size > MAX_ETAGS) etags.delete(etags.keys().next().value!);
        }
        return response;
      } catch (error: any) {
        // Not modified: the cached answer is still current (and kept as most recently used).
        if (cached && error.status === 304) return etags.delete(key!), etags.set(key!, cached), cached.response;
        if (!read || attempt >= 2 || ![500, 502, 503, 504].includes(error.status)) throw error;
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
  });
  return octokit;
};

/** GitHub's rate limit answer (403/429 with no requests left), as opposed to a permission error. */
export const isRateLimited = (error: any) =>
  (error?.status === 403 || error?.status === 429) && (error.response?.headers?.["x-ratelimit-remaining"] === "0" || /rate limit/i.test(String(error.message)));

export class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const getTree = async (octokit: Octokit, owner: string, repo: string, branch: string) => {
  const { data } = await octokit.git.getTree({ owner, repo, tree_sha: branch, recursive: "true" });
  if (data.truncated) console.warn(`[github] tree truncated for ${owner}/${repo}@${branch}`); // shortcut: >100k files are partially listed, switch to per-folder reads if a real site hits it
  return {
    sha: data.sha,
    entries: data.tree.filter((e) => e.type === "blob" || e.type === "tree") as TreeEntry[],
  };
};

const getCached = db.prepare("SELECT text FROM blob_cache WHERE sha = ?");
const putCached = db.prepare("INSERT OR IGNORE INTO blob_cache (sha, text) VALUES (?, ?)");
const GRAPHQL_CHUNK = 50;

/** Returns text for each blob (null for binary/missing), keyed by path. */
export const readBlobs = async (octokit: Octokit, owner: string, repo: string, blobs: TreeEntry[]) => {
  const result = new Map<string, string | null>();
  const missing: TreeEntry[] = [];
  for (const blob of blobs) {
    const row = getCached.get(blob.sha) as { text: string } | undefined;
    if (row) result.set(blob.path, row.text);
    else missing.push(blob);
  }

  for (let i = 0; i < missing.length; i += GRAPHQL_CHUNK) {
    const chunk = missing.slice(i, i + GRAPHQL_CHUNK);
    const query = `query ($owner: String!, $repo: String!) { repository(owner: $owner, name: $repo) { ${chunk
      .map((b, j) => `b${j}: object(oid: "${b.sha}") { ... on Blob { text isBinary } }`)
      .join(" ")} } }`;
    const data: any = await octokit.graphql(query, { owner, repo });
    chunk.forEach((blob, j) => {
      const node = data.repository[`b${j}`];
      const text = node && !node.isBinary ? (node.text as string) : null;
      if (text != null) putCached.run(blob.sha, text);
      result.set(blob.path, text);
    });
  }
  return result;
};

export const readBlob = async (octokit: Octokit, owner: string, repo: string, blob: TreeEntry) =>
  (await readBlobs(octokit, owner, repo, [blob])).get(blob.path) ?? null;

type Author = { name: string; email: string };

export const saveFile = async (
  octokit: Octokit,
  params: { owner: string; repo: string; branch: string; path: string; content: string; sha?: string; message: string; base64?: boolean; author?: Author },
) => {
  const { data } = await octokit.repos.createOrUpdateFileContents({
    owner: params.owner,
    repo: params.repo,
    branch: params.branch,
    path: params.path,
    message: params.message,
    sha: params.sha,
    author: params.author,
    content: params.base64 ? params.content : Buffer.from(params.content, "utf8").toString("base64"),
  });
  return { sha: data.content?.sha, commit: data.commit.sha };
};

export const deleteFile = async (
  octokit: Octokit,
  params: { owner: string; repo: string; branch: string; path: string; sha: string; message: string; author?: Author },
) => {
  await octokit.repos.deleteFile(params);
};

export const listRepos = async (octokit: Octokit) =>
  (await octokit.repos.listForAuthenticatedUser({ sort: "pushed", per_page: 100 })).data;

export const listBranches = async (octokit: Octokit, owner: string, repo: string) =>
  (await octokit.repos.listBranches({ owner, repo, per_page: 100 })).data.map((b) => b.name);

/** The signed-in user plus the organizations they belong to. */
export const listAccounts = async (octokit: Octokit) => {
  const [{ data: me }, orgs] = await Promise.all([
    octokit.users.getAuthenticated(),
    octokit.orgs.listForAuthenticatedUser({ per_page: 100 }).then((r) => r.data).catch(() => []),
  ]);
  return [{ login: me.login, type: "User" as const }, ...orgs.map((o) => ({ login: o.login, type: "Organization" as const }))];
};

export type Change = { path: string; content?: string; sha?: string; delete?: true };

/**
 * One commit with several changes. Each change sets base64 `content`, reuses an
 * existing blob `sha` (moves), or deletes. Fails with 422 if the branch moved.
 */
export const commitFiles = async (
  octokit: Octokit,
  params: { owner: string; repo: string; branch: string; message: string; changes: Change[]; author?: Author },
) => {
  const { owner, repo, branch } = params;
  const { data: ref } = await octokit.git.getRef({ owner, repo, ref: `heads/${branch}` });
  const { data: head } = await octokit.git.getCommit({ owner, repo, commit_sha: ref.object.sha });
  const tree = await Promise.all(
    params.changes.map(async (c) => {
      if (c.delete) return { path: c.path, mode: "100644" as const, type: "blob" as const, sha: null };
      const sha = c.sha ?? (await octokit.git.createBlob({ owner, repo, content: c.content!, encoding: "base64" })).data.sha;
      return { path: c.path, mode: "100644" as const, type: "blob" as const, sha };
    }),
  );
  const { data: newTree } = await octokit.git.createTree({ owner, repo, base_tree: head.tree.sha, tree });
  const { data: commit } = await octokit.git.createCommit({ owner, repo, message: params.message, tree: newTree.sha, parents: [head.sha], author: params.author });
  await octokit.git.updateRef({ owner, repo, ref: `heads/${branch}`, sha: commit.sha });
  return commit.sha;
};

const getDate = db.prepare("SELECT date FROM media_date WHERE owner = ? AND repo = ? AND path = ? AND sha = ?");
const putDate = db.prepare("INSERT OR IGNORE INTO media_date (owner, repo, path, sha, date) VALUES (?, ?, ?, ?, ?)");

/** Date of the last commit that touched each file, cached by blob sha. */
export const lastCommitDates = async (octokit: Octokit, owner: string, repo: string, branch: string, files: TreeEntry[]) => {
  const result = new Map<string, string>();
  const missing: TreeEntry[] = [];
  for (const f of files) {
    const row = getDate.get(owner, repo, f.path, f.sha) as { date: string } | undefined;
    if (row) result.set(f.path, row.date);
    else missing.push(f);
  }
  for (let i = 0; i < missing.length; i += GRAPHQL_CHUNK) {
    const chunk = missing.slice(i, i + GRAPHQL_CHUNK);
    const query = `query ($owner: String!, $repo: String!, $ref: String!) { repository(owner: $owner, name: $repo) { ref(qualifiedName: $ref) { target { ... on Commit { ${chunk
      .map((f, j) => `f${j}: history(first: 1, path: ${JSON.stringify(f.path)}) { nodes { committedDate } }`)
      .join(" ")} } } } } }`;
    const data: any = await octokit.graphql(query, { owner, repo, ref: `refs/heads/${branch}` });
    const target = data.repository.ref?.target ?? {};
    chunk.forEach((f, j) => {
      const date = target[`f${j}`]?.nodes?.[0]?.committedDate;
      if (!date) return;
      putDate.run(owner, repo, f.path, f.sha, date);
      result.set(f.path, date);
    });
  }
  return result;
};
