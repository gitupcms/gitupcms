/**
 * Rules for what the editors send to be committed. Images are staged: the upload only stores a git blob, and the file
 * enters the repo in the same commit as the text that uses it (one commit, one deploy).
 */
export type StagedImage = { path: string; blob: string };

/** Why an image may not be committed at `path`, or null. `folder`: the site's media folder. */
export const imageProblem = (image: { path: string; blob?: unknown }, folder: string, exists: (path: string) => unknown): "folder" | "blob" | null => {
  if (!image.path.startsWith(`${folder}/`) || image.path.split("/").includes("..") || exists(image.path) || !/\.(png|jpg|webp|gif|avif|svg)$/.test(image.path)) return "folder";
  return typeof image.blob === "string" && /^[0-9a-f]{40}$/.test(image.blob) ? null : "blob";
};

/** SVG is markup: opened on its own it would run scripts on the site's address. */
export const unsafeSvg = (text: string) => /<\s*(?:script|foreignObject|iframe)\b|\son\w+\s*=|(?:java|vb)script:|<!ENTITY/i.test(text);

const withoutCode = (text: string) => text.replace(/^(```|~~~)[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");
const ACTIVE = /<\s*(?:script|iframe|object|embed)\b|<[^>]+\son\w+\s*=|(?:java|vb)script:/i;
/** MDX runs `{…}`, imports and exports while the site builds. */
const MDX = /[{}]|^\s*(?:import|export)\b/;

/** Text a site's edit token may not put into a code file: it could be read as code there. Prose in brackets with a space is fine. */
export const looksLikeCode = (path: string, text: string) => /\.(?:astro|[cm]?[jt]sx?|svelte|vue|html|mdx|css)$/.test(path) && /[`{}<>=]|\w\(|^\s*(?:import|export)\b/m.test(text);

/**
 * What a site's edit token may write. The token lives in the browser on the site itself, where every script of the
 * page can read it, so it writes Markdown content only and can't add anything that runs: not code files, not new scripts.
 */
export const tokenMayWrite = (path: string, next: string, current: string | null) => {
  if (!/^src\/.+\.mdx?$/.test(path) || current === null) return false;
  const known = new Set(withoutCode(current).split(/\r?\n/));
  const added = withoutCode(next).split(/\r?\n/).filter((line) => !known.has(line));
  return !added.some((line) => ACTIVE.test(line) || (path.endsWith(".mdx") && MDX.test(line)));
};
