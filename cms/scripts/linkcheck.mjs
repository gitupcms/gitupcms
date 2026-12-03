// Lists internal links (href/action starting with "/") in a built site's dist that point to no built page.
// Usage: node scripts/linkcheck.mjs apps/<starter>/dist   (exit 1 when something is broken)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.argv[2] ?? "dist";
const html = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? html(join(dir, f)) : f.endsWith(".html") ? [join(dir, f)] : []));
const exists = (url) => {
  const p = join(root, decodeURI(url));
  return (existsSync(p) && statSync(p).isFile()) || existsSync(join(p, "index.html")) || existsSync(`${p.replace(/\/$/, "")}.html`);
};
const broken = new Map();
for (const file of html(root))
  for (const [, url] of readFileSync(file, "utf8").matchAll(/(?:href|action)="(\/(?!\/)[^"#?]*)/g))
    if (!exists(url)) broken.set(url, broken.get(url) ?? `/${relative(root, file)}`);
for (const [url, page] of broken) console.log(`${url}  <- ${page}`);
console.log(`broken: ${broken.size}`);
process.exit(broken.size ? 1 : 0);
