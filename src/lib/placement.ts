import { parseFragment } from "parse5";

export type Position = "before" | "after";

type Node = { nodeName: string; tagName?: string; childNodes?: Node[]; value?: string };
const textOf = (n: Node): string => (n.nodeName === "#text" ? (n.value ?? "") : (n.childNodes ?? []).map(textOf).join(""));
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** The prompt line for a selected element: what the user wants done with it. */
export const placementHint = (position: unknown) =>
  position === "before" || position === "after"
    ? `the user wants something new added right ${position.toUpperCase()} this element, as its sibling (not inside it, not elsewhere on the page)`
    : "the user may change this element itself, or add something; if they add something without saying where, put it right after this element";

const topElements = (html: string) => (parseFragment(html) as unknown as Node).childNodes?.filter((n) => n.tagName) ?? [];

/** Whether the AI's preview html for a selected element has something new beside it (more top-level elements than before). */
export const addsBeside = (originalHtml: string, newHtml: string) => topElements(newHtml).length > Math.max(1, topElements(originalHtml).length);

/**
 * Checks the AI's preview html for one selected element against the placement the user picked.
 * One top-level element means it was changed in place (or something was added inside it): nothing to check.
 * Otherwise the selected element (same tag, closest text) must come first for "after" and last for "before".
 */
export const placementError = (originalHtml: string, newHtml: string, position: unknown): string | null => {
  if (position !== "before" && position !== "after") return null;
  const [original] = topElements(originalHtml);
  const nodes = topElements(newHtml);
  if (!original || nodes.length < 2) return null;
  const text = norm(textOf(original));
  const same = nodes.map((n, i) => ({ n, i })).filter(({ n }) => n.tagName === original.tagName);
  // shortcut: matches by tag and text, so a selected element whose tag and text both changed is not found and passes unchecked.
  const match = same.find(({ n }) => norm(textOf(n)) === text) ?? (same.length === 1 ? same[0] : undefined);
  if (!match) return null;
  const want = position === "after" ? 0 : nodes.length - 1;
  if (match.i === want) return null;
  return `The new content must go right ${position} the selected <${original.tagName}>${text ? ` ("${text.slice(0, 60)}")` : ""}, but your answer puts it on the other side. Move it in the source so it renders ${position} that element, and give the html in page order.`;
};

/**
 * Without a source attribute (astro dev of Astro 7 does not add them): the imported components that can render
 * the selected element, i.e. that contain its tag; the ones with its text written out first, then the fewest such tags.
 */
export const renderingComponents = (components: [path: string, src: string][], html: string, text: string, context: string[] = []) => {
  const tag = /^\s*<([a-z][a-z0-9-]*)/i.exec(html)?.[1]?.toLowerCase();
  if (!tag) return [];
  const count = (src: string) => src.match(new RegExp(`<${tag}[\\s>/]`, "gi"))?.length ?? 0;
  const has = (src: string) => Boolean(text.trim() && src.includes(text.trim()));
  // Text from a variable ({t.actions?.contact}) is not in the source, but class lists usually are, word for word:
  // the element's own, then its closest ancestors' (a bare <bdi>{s.phone}</bdi> is told apart by the link around it).
  const clean = (c: string) => c.replace(/\bastro-[\w-]+/g, "").replace(/\s+/g, " ").trim();
  const classes = [/^\s*<[^>]*?\sclass="([^"]+)"/i.exec(html)?.[1] ?? "", ...context].map(clean);
  const styled = (src: string) => {
    const flat = src.replace(/\s+/g, " ");
    return classes.reduce((n, c, i) => n + (c.length >= 12 && flat.includes(c) ? 2 ** (classes.length - i) : 0), 0);
  };
  return components
    .filter(([, src]) => count(src) > 0)
    .sort(([, a], [, b]) => Number(has(b)) - Number(has(a)) || styled(b) - styled(a) || count(a) - count(b))
    .map(([path]) => path);
};
