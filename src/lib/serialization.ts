/**
 * Frontmatter and data-file (de)serialization, ported from Pages CMS
 * `lib/serialization.ts`. Astro content uses YAML frontmatter, JSON, YAML and TOML.
 */

import YAML from "yaml";
import { parse as parseToml, stringify as stringifyToml } from "smol-toml";
import type { Format } from "./detect";

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/;

export const parse = (content = "", format: Format = "yaml-frontmatter"): Record<string, any> => {
  if (format === "json") return content.trim() ? JSON.parse(content) : {};
  if (format === "yaml") return YAML.parse(content, { strict: false, uniqueKeys: false }) ?? {};
  if (format === "toml") return parseToml(content);

  const match = FRONTMATTER.exec(content);
  if (!match) return { body: content };
  const data = match[1].trim() ? YAML.parse(match[1], { strict: false, uniqueKeys: false }) ?? {} : {};
  data.body = (match[2] ?? "").replace(/^\r?\n/, "");
  return data;
};

export const stringify = (data: Record<string, any> = {}, format: Format = "yaml-frontmatter") => {
  if (format === "json") return `${JSON.stringify(data, null, 2)}\n`;
  if (format === "yaml") return Object.keys(data).length ? YAML.stringify(data) : "";
  if (format === "toml") return `${stringifyToml(data)}\n`;

  const { body = "", ...frontmatter } = data;
  const yaml = Object.keys(frontmatter).length ? YAML.stringify(frontmatter).trim() + "\n" : "";
  return `---\n${yaml}---\n${body}`;
};
