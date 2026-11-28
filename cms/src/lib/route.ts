/** Which src/pages file Astro would render for a path. Pure, so it can be tested without a site. */

const LOCALE_REST = /^\[\.\.\.(locale|lang)\]$/;
const LOCALE = /^[a-z]{2}(-[a-z]{2,4})?$/i;
const isRest = (s: string) => s.startsWith("[...");
const isDynamic = (s: string) => /^\[.+\]$/.test(s);

const matches = (route: string[], parts: string[]): boolean => {
  const [head, ...tail] = route;
  if (head === undefined) return !parts.length;
  // `[...locale]` is a prefix of at most one language code, not a catch-all.
  if (LOCALE_REST.test(head)) return matches(tail, parts) || (LOCALE.test(parts[0] ?? "") && matches(tail, parts.slice(1)));
  if (isRest(head)) return parts.some((_, i) => matches(tail, parts.slice(i + 1))) || matches(tail, parts);
  if (!parts.length || (head !== parts[0] && !isDynamic(head))) return false;
  return matches(tail, parts.slice(1));
};

/** `files` are src/pages paths. Most static segments wins, then the fewest rest parts, then the longer route. */
export const matchRoute = (files: string[], path: string): string | null => {
  const clean = path.split(/[?#]/)[0].replace(/^\/+|\/+$/g, "");
  const parts = clean ? clean.split("/") : [];
  const found = files
    .map((file) => ({ file, route: file.slice("src/pages/".length).replace(/\.(astro|md|mdx)$/, "").replace(/(^|\/)index$/, "").split("/").filter(Boolean) }))
    .filter((c) => matches(c.route, parts));
  const rank = (r: string[]) => [r.filter((s) => !isDynamic(s)).length, -r.filter(isRest).length, r.length];
  found.sort((a, b) => {
    const [x, y] = [rank(a.route), rank(b.route)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
  });
  return found[0]?.file ?? null;
};
