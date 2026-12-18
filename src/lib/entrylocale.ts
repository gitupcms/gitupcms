import type { TreeEntry } from "./detect.ts";

/**
 * The language folders a new entry of a collection goes into: the site's locales (src/content/site/<locale>.json)
 * when the collection's files already sit in locale folders, or, while it is empty, when the other collections' do.
 * Empty when the site is not localized this way.
 */
export const entryLocales = (tree: Pick<TreeEntry, "path" | "type">[], collectionPath: string): string[] => {
  const paths = tree.filter((e) => e.type === "blob").map((e) => e.path);
  const locales = paths.map((p) => p.match(/^src\/content\/site\/([^/]+)\.json$/)?.[1]).filter((l): l is string => Boolean(l));
  if (!locales.length) return [];
  const inLocaleDir = (p: string) => p.split("/").length > 4 && locales.includes(p.split("/")[3]);
  const own = paths.filter((p) => p.startsWith(`${collectionPath}/`));
  const sample = own.length ? own : paths.filter((p) => /^src\/content\/[^/]+\/[^/]+\/.+\.mdx?$/.test(p));
  return sample.length && sample.filter(inLocaleDir).length * 2 > sample.length ? locales : [];
};
