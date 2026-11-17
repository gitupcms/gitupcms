/**
 * Gives a site made before template manifests a `.gitupcms/template.json`, so Configure site can offer template updates.
 *   node scripts/adopt-site.ts <owner/repo> <template> [--commit <sha>] [--branch main] [--write]
 * Without --write it only reports. --commit: the monorepo commit the site was made from (default: HEAD).
 * Only files that still match that template version are tracked; edited or localized ones are left out, so updates never touch them.
 * Needs `gh` signed in with write access to the site's repo.
 */
import { execFileSync } from "node:child_process";
import { isSiteOwned, MANIFEST, type Manifest } from "../src/lib/templateupdate.ts";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined;
const [repo, template] = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
if (!repo?.includes("/") || !template) throw new Error("Usage: node scripts/adopt-site.ts <owner/repo> <template> [--commit <sha>] [--branch main] [--write]");
const branch = flag("branch") ?? "main";
const run = (cmd: string, argv: string[], input?: string) => execFileSync(cmd, argv, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, input });

const commit = run("git", ["rev-parse", flag("commit") ?? "HEAD"]).trim();
const prefix = `cms/apps/${template}/`;
const tracked = new Map<string, string>();
for (const line of run("git", ["ls-tree", "-r", "--full-tree", commit, prefix]).split("\n").filter(Boolean)) {
  const [meta, path] = line.split("\t");
  tracked.set(path.slice(prefix.length), meta.split(" ")[2]); // A git blob sha is the hash the manifest keeps.
}
if (!tracked.size) throw new Error(`No template "${template}" at ${commit.slice(0, 7)}.`);

const tree = JSON.parse(run("gh", ["api", `repos/${repo}/git/trees/${branch}?recursive=1`]));
const repoFiles = new Map<string, string>((tree.tree as any[]).filter((e) => e.type === "blob").map((e) => [e.path, e.sha]));
const files = Object.fromEntries([...tracked].filter(([path, sha]) => !isSiteOwned(path) && repoFiles.get(path) === sha).sort(([a], [b]) => a.localeCompare(b)));
const total = [...tracked.keys()].filter((p) => !isSiteOwned(p)).length;
console.log(`${repo} @ ${template} ${commit.slice(0, 7)}: ${Object.keys(files).length} of ${total} template files still match; the other ${total - Object.keys(files).length} are left alone.`);

if (!args.includes("--write")) {
  console.log("Dry run. Add --write to commit the manifest.");
  process.exit(0);
}
const manifest: Manifest = { template, version: `adopted-${commit.slice(0, 7)}`, files };
const sha = repoFiles.get(MANIFEST);
run("gh", ["api", "-X", "PUT", `repos/${repo}/contents/${MANIFEST}`, "--input", "-"], JSON.stringify({
  message: "Record the site's template files (via Gitupcms)",
  content: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`).toString("base64"),
  branch,
  ...(sha && { sha }),
}));
console.log(`Wrote ${MANIFEST} to ${repo}@${branch}.`);
