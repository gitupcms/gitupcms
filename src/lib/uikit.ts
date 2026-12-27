/** The site's own UI kit (Bejamas UI in src/ui): what the AI is told about it, and the check that it used it. */

/** Components a section is usually made of: the AI gets how to write these, not only their names. */
export const KIT_SHOWN = ["button", "card", "carousel", "accordion", "tabs", "badge", "avatar", "dialog", "table", "marquee"];

/** How a component is used, from the comment in its file: the usage and props, without the long list of examples. */
export const kitUsage = (name: string, index: string, source: string) => {
  const comment = /\/\*\*([\s\S]*?)\*\//.exec(source)?.[1].replace(/^ *\* ?/gm, "") ?? "";
  const part = (tag: string) => new RegExp(`@${tag}\\b([\\s\\S]*?)(?=\\n@[a-z]+|$)`).exec(comment)?.[1].trim() ?? "";
  const exported = [...index.matchAll(/default as (\w+)/g)].map((m) => m[1]);
  const text = [part("usage"), part("props")].filter(Boolean).join("\n").replace(/@bejamas\/ui\/components\//g, "@/ui/").slice(0, 1600);
  return `${name}: import { ${exported.join(", ")} } from "@/ui/${name}"${text ? `\n${text}` : ""}`;
};

type Edit = { path?: unknown; search?: unknown; replace?: unknown };
/** Hand-written markup, and the kit's component for it. */
const RAW: [RegExp, string][] = [
  [/<button\b/g, "button"],
  [/<dialog\b/g, "dialog"],
  [/<details\b/g, "accordion"],
  [/<table\b/g, "table"],
  [/<select\b/g, "native-select"],
  [/<textarea\b/g, "textarea"],
  [/<input\b(?![^>]*type=["'](?:hidden|radio|checkbox|file|range)["'])/g, "input"],
  [/\bsnap-(?:x|y)\b/g, "carousel"],
];
const SCRIPT = /<script\b(?![^>]*application\/ld\+json)|\sclient:(?:load|idle|visible|media|only)\b|<[a-zA-Z][^>]*\son[a-z]+=["'{]/g;

/**
 * What the edits add that must not be hand-written. Counted over all edits, before against after: code that was there and
 * only moved is no problem. `script`: JavaScript of its own. `raw`: kit components it wrote by hand.
 */
export const kitProblems = (edits: unknown, kit: string[]): { script: boolean; raw: string[] } => {
  const list = (Array.isArray(edits) ? (edits as Edit[]) : []).filter((e) => typeof e?.path === "string" && /\.(astro|html|tsx|jsx)$/.test(e.path) && !/^\/?src\/ui\//.test(e.path));
  const count = (re: RegExp, key: "search" | "replace") => list.reduce((n, e) => n + (typeof e[key] === "string" ? [...(e[key] as string).matchAll(re)].length : 0), 0);
  const added = (re: RegExp) => count(re, "replace") > count(re, "search");
  return { script: added(SCRIPT), raw: RAW.filter(([re, name]) => kit.includes(name) && added(re)).map(([, name]) => name) };
};
