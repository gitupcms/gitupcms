// Copies our open-source plugins from their npm packages into src/, unchanged: WuppyCMS only restyles them.
// Copied rather than imported because the plugin reaches its host (db, auth, design) by path, so in src/ it uses ours.
// Design lives in files not listed here (components/ui, styles), which each side owns.
// `node scripts/sync-plugins.mjs` copies, `--check` fails if a copy differs from the open-source repo.
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const to = join(root, "src");

const PLUGINS = [
  {
    // npmjs.com/package/@gitupcms/comments (version pinned in package.json)
    from: join(root, "node_modules/@gitupcms/comments/src"),
    shared: ["plugins/comments", "lib/smtp.ts", "lib/email.ts", "lib/post.ts"],
    // WuppyCMS-only files inside the shared folder (its GitHub-based admin page and API)
    keep: ["plugins/comments/pages/admin.astro", "plugins/comments/api/admin.ts", "plugins/comments/README.md"],
  },
];

const files = (dir) =>
  statSync(dir).isDirectory() ? readdirSync(dir).flatMap((name) => files(join(dir, name))) : [dir];
const check = process.argv.includes("--check");
let bad = [];

for (const { from, shared, keep } of PLUGINS) {
  if (!existsSync(from)) throw new Error(`Missing ${from}: run pnpm install.`);
  const wanted = shared.flatMap((p) => files(join(from, p))).map((f) => relative(from, f));
  const ours = shared
    .flatMap((p) => (existsSync(join(to, p)) ? files(join(to, p)) : []))
    .map((f) => relative(to, f))
    .filter((f) => !keep.includes(f));
  if (check) {
    const stale = wanted.filter((f) => !existsSync(join(to, f)) || !readFileSync(join(from, f)).equals(readFileSync(join(to, f))));
    bad.push(...stale, ...ours.filter((f) => !wanted.includes(f)));
  } else {
    for (const f of ours) rmSync(join(to, f));
    for (const f of wanted) cpSync(join(from, f), join(to, f));
    console.log(`Copied ${wanted.length} files from ${relative(root, from)}.`);
  }
}

if (bad.length) {
  console.error(`Differs from the open-source plugins (edit the package, publish, bump it here, then pnpm sync):\n${bad.map((f) => `  ${f}`).join("\n")}`);
  process.exit(1);
}
if (check) console.log("Open-source plugin files match.");
