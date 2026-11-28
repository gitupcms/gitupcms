/**
 * YAML sanity for a file the site will commit: a `.yml`/`.yaml` file whole, a Markdown/MDX frontmatter block.
 * YAML that was already broken is not a new problem, so a change to it is still allowed.
 */

import { parse as parseYaml } from "yaml";

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/** The YAML text a file holds, or null when it has none. */
const yamlOf = (path: string, content: string) => {
  if (/\.ya?ml$/i.test(path)) return content;
  if (!/\.mdx?$/i.test(path)) return null;
  return FRONTMATTER.exec(content)?.[1] ?? null;
};

const parses = (yaml: string) => {
  try {
    parseYaml(yaml, { strict: false, uniqueKeys: false });
    return true;
  } catch {
    return false;
  }
};

/** True when `after` is YAML the site can still read: broken YAML is refused only where `before` was readable. */
export const yamlOk = (path: string, before: string | null | undefined, after: string) => {
  const next = yamlOf(path, after);
  if (next == null || parses(next)) return true;
  const previous = before == null ? null : yamlOf(path, before);
  return previous != null && !parses(previous);
};
