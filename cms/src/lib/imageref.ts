/**
 * Replace image (AI Editor): from a rendered <img> back to its file in the repo, and the place the code names it.
 * The new image goes next to the old one, so the code's reference keeps its form (`/images/a.webp`,
 * `../assets/a.webp`, an import, a content field …) with only the file name swapped.
 */
export const IMAGE_FILE = /\.(png|jpe?g|webp|gif|avif|svg)$/i;

/** The repo image a rendered <img> URL comes from: astro dev (/_image?href=, /@fs/…, /src/…), a build (/_astro/name.hash.ext) or public/. */
export const imageFileOf = (paths: string[], url: string): string | null => {
  let u: URL;
  try {
    u = new URL(url, "http://site");
  } catch {
    return null;
  }
  if (u.pathname.endsWith("/_image")) {
    const href = u.searchParams.get("href");
    return href ? imageFileOf(paths, href) : null;
  }
  const path = decodeURIComponent(u.pathname);
  const images = paths.filter((p) => IMAGE_FILE.test(p));
  const direct = images.filter((p) => path.endsWith(`/${p}`) || `public${path}` === p).sort((a, b) => b.length - a.length)[0];
  if (direct) return direct;
  // shortcut: a built file is matched by name only (name.hash.ext); a name used by two images isn't resolved.
  const built = /\/_astro\/([^/.]+)\.[^/]+$/.exec(path)?.[1];
  const hits = built ? images.filter((p) => !p.startsWith("public/") && p.split("/").pop()!.replace(/\.[^.]+$/, "") === built) : [];
  return hits.length === 1 ? hits[0] : null;
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A file name as a path in code: after a quote or "/", before a quote, ")", "?", "#" or a space. */
const refOf = (name: string) => new RegExp(`(?<=[/"'\`])${escape(name)}(?=[?#"'\`)\\s]|$)`, "gm");

export const countImageRefs = (text: string, name: string) => text.match(refOf(name))?.length ?? 0;
export const swapImageRef = (text: string, name: string, next: string) => text.replace(refOf(name), () => next);
