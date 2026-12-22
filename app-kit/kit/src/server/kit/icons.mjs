/**
 * Gitupcms app kit. Do not edit: the publish check compares these files with the originals.
 * The icons the source names ("lucide:phone"), for astro-icon's `include`. Without it every icon of every installed set goes into
 * the Worker, which Cloudflare's free plan refuses above 3 MB.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const usedIcons = (root = process.cwd()) => {
  const sets = join(root, "node_modules/@iconify-json");
  const include = {};
  if (!existsSync(sets)) return include;
  const text = readdirSync(join(root, "src"), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.(astro|[cm]?[jt]sx?|mdx?|json|ya?ml)$/.test(f.name))
    .map((f) => readFileSync(join(f.parentPath, f.name), "utf8"))
    .join("\n");
  for (const set of readdirSync(sets)) {
    const all = JSON.parse(readFileSync(join(sets, set, "icons.json"), "utf8"));
    const names = new Set([...text.matchAll(new RegExp(`\\b${set}:([a-z0-9][a-z0-9-]*)`, "g"))].map((m) => m[1]));
    include[set] = [...names].filter((n) => all.icons[n] || all.aliases?.[n]);
  }
  return include;
};
