// A stand-in for the parts of GitHub's API one small Astro site needs, kept in memory. Only for the local end-to-end tests.
import { createHash } from "node:crypto";
import { createServer } from "node:http";

const main = new Map([
  ["package.json", JSON.stringify({ dependencies: { astro: "^5.0.0" } })],
  // One language, with its own words in the addresses.
  ["astro.config.mjs", 'import { defineConfig } from "astro/config";\nexport default defineConfig({ i18n: { locales: ["tr"], defaultLocale: "tr", routing: { prefixDefaultLocale: false } } });\n'],
  ["src/content/paths.json", '{ "tr": { "contact": "iletisim" } }'],
  ["src/pages/[...locale]/[contact].astro", "<h1>Contact</h1>\n"],
  [
    "src/content.config.ts",
    `import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";
const blog = defineCollection({ loader: glob({ pattern: "**/*.md", base: "./src/content/blog" }), schema: z.object({ title: z.string(), draft: z.boolean().default(false) }) });
export const collections = { blog };
`,
  ],
  ["src/content/blog/hello.md", "---\ntitle: Hello\ndraft: true\n---\nHi.\n"],
]);
/** Files per branch; `pulls`: open pull requests into main. */
const branches = new Map([["main", main]]);
let pulls = [];
const made = new Map();
let tree = [];
const asked = [];
const blobSha = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const user = { id: 1, login: "e2e" };

createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const input = body ? JSON.parse(body) : {};
  const send = (status, data) => (res.writeHead(status, { "content-type": "application/json" }), res.end(JSON.stringify(data)));
  const url = new URL(req.url, "http://x");
  const path = decodeURIComponent(url.pathname);
  const file = path.replace(/^\/repos\/e2e\/site\/contents\//, "");
  if (path === "/") return send(200, {});
  // A stand-in for the AI too: a translation becomes "[AI] <the new text>"; what it was asked is kept for the tests.
  if (path === "/ai/chat/completions") {
    asked.push(input.messages.map((m) => String(m.content)));
    const change = /Before: (.*)\nAfter: (.*)/.exec(asked.at(-1)[1]);
    if (!change) return send(404, { error: { message: "Not in the stand-in" } });
    return send(200, { choices: [{ message: { content: JSON.stringify({ edits: [{ search: "Old text", replace: `[AI] ${change[2]}` }] }) } }] });
  }
  if (path === "/ai/asked") return send(200, asked);
  if (path === "/repos/e2e/site") return send(200, { id: 1, name: "site", full_name: "e2e/site", owner: user, homepage: null, default_branch: "main", permissions: { admin: true, push: true, pull: true } });
  if (path.startsWith("/repos/e2e/site/git/trees/")) {
    const tree = [...main].map(([p, text]) => ({ path: p, type: "blob", mode: "100644", sha: blobSha(text), size: text.length }));
    return send(200, { sha: blobSha(JSON.stringify(tree)), tree, truncated: false });
  }
  if (path === "/graphql") {
    const texts = new Map([...branches.values()].flatMap((files) => [...files.values()]).map((text) => [blobSha(text), text]));
    const blobs = Object.fromEntries([...input.query.matchAll(/(b\d+): object\(oid: "(\w+)"\)/g)].map(([, key, sha]) => [key, texts.has(sha) ? { text: texts.get(sha), isBinary: false } : null]));
    return send(200, { data: { repository: { ref: null, ...blobs } } });
  }
  const files = branches.get(input.branch ?? url.searchParams.get("ref") ?? "main") ?? new Map();
  if (file !== path && req.method === "GET" && files.has(file)) return send(200, { type: "file", sha: blobSha(files.get(file)), content: Buffer.from(files.get(file)).toString("base64") });
  if (file !== path && req.method === "PUT") {
    const text = Buffer.from(input.content, "base64").toString("utf8");
    files.set(file, text);
    return send(200, { content: { sha: blobSha(text) }, commit: { sha: blobSha(`${file}${text}`) } });
  }
  if (file !== path && req.method === "DELETE") return files.delete(file), send(200, { commit: { sha: blobSha(file) } });
  // A commit of several files: blobs, a tree of them, and the branch moved to it.
  if (path === "/repos/e2e/site/git/blobs") {
    const text = Buffer.from(input.content, "base64").toString("utf8");
    made.set(blobSha(text), text);
    return send(201, { sha: blobSha(text) });
  }
  if (path.startsWith("/repos/e2e/site/git/commits/")) return send(200, { sha: "head", tree: { sha: "base" } });
  if (path === "/repos/e2e/site/git/trees") return (tree = input.tree), send(201, { sha: "tree" });
  if (path === "/repos/e2e/site/git/commits") return send(201, { sha: "next" });
  if (path === "/repos/e2e/site/git/refs/heads/main" && req.method === "PATCH") {
    for (const f of tree) f.sha ? main.set(f.path, made.get(f.sha)) : main.delete(f.path);
    return send(200, {});
  }
  const ref = /^\/repos\/e2e\/site\/git\/refs?\/heads\/(.+)$/.exec(path)?.[1];
  if (ref && req.method === "GET" && branches.has(ref)) return send(200, { ref: `refs/heads/${ref}`, object: { sha: blobSha(ref) } });
  if (ref && req.method === "DELETE") return branches.delete(ref), res.writeHead(204).end();
  if (path === "/repos/e2e/site/git/refs" && req.method === "POST") return branches.set(input.ref.replace("refs/heads/", ""), new Map(main)), send(201, {});
  if (path === "/repos/e2e/site/pulls" && req.method === "GET") return send(200, pulls.filter((p) => !url.searchParams.get("head") || url.searchParams.get("head") === `e2e:${p.head.ref}`));
  if (path === "/repos/e2e/site/pulls" && req.method === "POST") {
    const pull = { number: Date.now(), title: input.title, html_url: "http://x", updated_at: new Date().toISOString(), user, head: { ref: input.head, sha: blobSha(input.head), repo: { full_name: "e2e/site" } } };
    pulls.push(pull);
    return send(201, pull);
  }
  const pull = pulls.find((p) => path.startsWith(`/repos/e2e/site/pulls/${p.number}`));
  if (pull && (req.method === "PUT" || req.method === "PATCH")) {
    if (req.method === "PUT") for (const [p, text] of branches.get(pull.head.ref)) main.set(p, text);
    pulls = pulls.filter((p) => p !== pull);
    return send(200, {});
  }
  send(404, { message: `Not in the stand-in: ${req.method} ${path}` });
}).listen(Number(process.env.PORT), "127.0.0.1");
