/**
 * Clean-up of sites made before the rename and before the preview moved into the CMS: the WuppyCMS file and
 * identifier names become Gitupcms, and the old preview bridge (nothing talks to it any more, and it answered any
 * page that framed the site) is removed. Runs with a Redeploy.
 */
import { blobHash, type Manifest } from "./templateupdate.ts";

const OLD_DIR = "src/components/wuppy/";
const NEW_DIR = "src/components/gitupcms/";
const BRIDGE = /^src\/components\/(?:Wuppycms|Gitupcms)Bridge\.astro$/;
/** Our own bridge, not a component of the site that happens to have the name. */
const OUR_BRIDGE = /(?:wuppycms|gitupcms):hello/;

export const needsRebrand = (paths: Iterable<string>) => [...paths].some((p) => p.startsWith(OLD_DIR) || BRIDGE.test(p));
/** The files the clean-up may change: source and the Astro config. */
export const rebrandable = (path: string) => /^(?:src\/(?!content\/).+\.(?:astro|[cm]?[jt]sx?)|astro\.config\.[cm]?[jt]s)$/.test(path);

const renameText = (text: string) =>
  text
    .replaceAll("components/wuppy/", "components/gitupcms/")
    .replaceAll("withWuppyFilter", "withGitupcmsFilter")
    .replaceAll("wuppySeo", "gitupcmsSeo")
    .replaceAll("wuppy-seo", "gitupcms-seo")
    .replaceAll("WuppyCMS", "Gitupcms");

/** The layout without the bridge's import and tag. */
export const dropBridge = (text: string) => {
  const name = /^[ \t]*import\s+(\w+)\s+from\s+["'][^"']*\b(?:Wuppycms|Gitupcms)Bridge\.astro["'][ \t]*;?[ \t]*\r?\n/m.exec(text);
  if (!name) return text;
  const tag = new RegExp(`^[ \\t]*<${name[1]}\\s*/>[ \\t]*\\r?\\n|<${name[1]}\\s*/>`, "gm");
  return text.replace(name[0], "").replace(tag, "");
};

/** `files`: path → text of the rebrandable files. `manifest`: the site's template manifest, kept in step. Pure. */
export const rebrandSite = (files: Map<string, string>, manifest: Manifest | null = null) => {
  const write = new Map<string, string>();
  const remove: string[] = [];
  const bridges = [...files].filter(([path, text]) => BRIDGE.test(path) && OUR_BRIDGE.test(text)).map(([path]) => path);
  // Page settings saved after the rename may have added the new folder already: then the old one is left alone.
  const rename = [...files.keys()].some((p) => p.startsWith(OLD_DIR)) && ![...files.keys()].some((p) => p.startsWith(NEW_DIR));
  const tracked = manifest ? { ...manifest.files } : null;

  for (const [path, text] of files) {
    if (bridges.includes(path)) {
      remove.push(path);
      if (tracked) delete tracked[path];
      continue;
    }
    const to = rename && path.startsWith(OLD_DIR) ? NEW_DIR + path.slice(OLD_DIR.length) : path;
    let next = rename ? renameText(text) : text;
    if (bridges.length) next = dropBridge(next);
    if (to === path && next === text) continue;
    write.set(to, next);
    if (to !== path) remove.push(path);
    if (tracked && tracked[path] !== undefined) {
      // A file the site never edited stays "never edited"; an edited one keeps its old hash, so it still counts as edited.
      const was = tracked[path];
      if (to !== path) delete tracked[path];
      tracked[to] = was === blobHash(text) ? blobHash(next) : was;
    }
  }
  return { write, remove, manifest: manifest && tracked ? { ...manifest, files: tracked } : null };
};
