/**
 * An image's alt text in the site's source: `<img>`, `<Image>` and `<Picture>` tags in .astro files (by the Astro
 * compiler's offsets) and `![alt](src)` in Markdown. An image is found by its address: the tag's literal `src`
 * (or the Markdown link) has the same path as the image on the rendered page.
 * Images imported in code (`src={hero}`) end up at /_astro/… and can't be traced back; their alt is edited in the code.
 */
import { parse } from "@astrojs/compiler-rs";

const pathOf = (src: string) => {
  try {
    return decodeURI(new URL(src, "http://x/").pathname);
  } catch {
    return src;
  }
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

type Hit = { at: number; alt: string | null; set: (text: string, alt: string | null) => string };

const astroHits = (text: string, want: string): Hit[] => {
  const hits: Hit[] = [];
  const visit = (n: any) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(visit);
    const open = n.type === "JSXElement" ? n.openingElement : null;
    if (open && /^(img|Image|Picture)$/.test(open.name?.name ?? "")) {
      const attrs: any[] = open.attributes ?? [];
      const src = attrs.find((a) => a.type === "JSXAttribute" && a.name?.name === "src");
      const alt = attrs.find((a) => a.type === "JSXAttribute" && a.name?.name === "alt");
      if (typeof src?.value?.value === "string" && pathOf(src.value.value) === want && (!alt || !alt.value || typeof alt.value.value === "string"))
        hits.push({
          at: src.start,
          alt: alt ? (alt.value?.value ?? "") : null,
          set: (t, v) => {
            const attr = v === null ? "" : `alt="${esc(v)}"`;
            if (alt) return t.slice(0, v === null ? t.slice(0, alt.start).trimEnd().length : alt.start) + attr + t.slice(alt.end);
            return v === null ? t : `${t.slice(0, src.end)} ${attr}${t.slice(src.end)}`;
          },
        });
    }
    for (const k in n) if (k !== "parent") visit(n[k]);
  };
  visit(parse(text).ast);
  return hits;
};

const MD = /!\[((?:\\.|[^\]\\])*)\]\(\s*<?([^)\s>]+)>?((?:\s+"[^"]*")?\s*)\)/g;
const mdHits = (text: string, want: string): Hit[] =>
  [...text.matchAll(MD)]
    .filter((m) => pathOf(m[2]) === want)
    .map((m) => {
      const at = m.index! + 2;
      return { at, alt: m[1], set: (t, v) => `${t.slice(0, at)}${(v ?? "").replace(/[[\]\\]/g, "\\$&")}${t.slice(at + m[1].length)}` };
    });

/** The places in a file that show the image at `src` (a page URL or path). */
const hits = (path: string, text: string, src: string) => {
  const want = pathOf(src);
  if (path.endsWith(".astro")) {
    try {
      return astroHits(text, want);
    } catch {
      return [];
    }
  }
  return /\.mdx?$/.test(path) ? mdHits(text, want) : [];
};

/** Does the file show the image? */
export const showsImage = (path: string, text: string, src: string) => hits(path, text, src).length > 0;
/** The image's alt in the file (the first place it's shown); null: no alt attribute. */
export const readAlt = (path: string, text: string, src: string) => hits(path, text, src)[0]?.alt ?? null;
/** The file with the image's alt set everywhere it's shown (null removes it; Markdown keeps an empty alt). */
export const writeAlt = (path: string, text: string, src: string, alt: string | null) => {
  // Back to front, so earlier offsets stay valid.
  let out = text;
  for (const h of hits(path, text, src).sort((a, b) => b.at - a.at)) out = h.set(out, alt);
  return out;
};
