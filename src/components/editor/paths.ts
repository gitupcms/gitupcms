/** Path helpers for image fields, shared by the editor and its test. */

const normalize = (parts: string[]) => {
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === ".") continue;
    if (p === "..") out.pop();
    else out.push(p);
  }
  return out;
};

const dirname = (path: string) => path.split("/").slice(0, -1).join("/");

/** How a media library writes links (Configure site → Media); default: site path for public/, else relative. */
export type LinkSettings = { input: string; link?: "site" | "relative" | "cdn" | "custom"; base?: string };

/** Value stored in frontmatter for a media file at `repoPath`. */
export const toFieldValue = (repoPath: string, entryPath: string, media?: LinkSettings) => {
  if (media && (media.link === "cdn" || media.link === "custom") && repoPath.startsWith(`${media.input}/`)) return `${media.base!.replace(/\/$/, "")}/${repoPath.slice(media.input.length + 1)}`;
  if (repoPath.startsWith("public/") && media?.link !== "relative") return repoPath.slice("public".length);
  // Astro's image() needs a path relative to the entry file.
  const from = dirname(entryPath).split("/").filter(Boolean);
  const to = repoPath.split("/");
  let i = 0;
  while (i < from.length && from[i] === to[i]) i++;
  const rel = [...from.slice(i).map(() => ".."), ...to.slice(i)].join("/");
  return rel.startsWith(".") ? rel : `./${rel}`;
};

/** Repo path for a frontmatter image value, or null for remote URLs. */
export const toRepoPath = (value: string, entryPath: string) => {
  if (!value || /^[a-z]+:\/\//i.test(value)) return null;
  if (value.startsWith("/")) return `public${value}`;
  return normalize([...dirname(entryPath).split("/"), ...value.split("/")]).join("/");
};

export const slugify = (text: string) =>
  text
    .replace(/ı/g, "i")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
