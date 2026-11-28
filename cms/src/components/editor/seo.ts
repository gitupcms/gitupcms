/** On-page SEO checks for the entry editor. Pure functions, so the test can run them without a DOM. */
import type { Key } from "@/lib/i18n";

export type CheckStatus = "good" | "improve" | "issue" | "na";
export type Check = {
  /** English label, also the check's id. */
  label: string;
  status: CheckStatus;
  hint: string;
  current?: string;
  /** Dictionary keys for the panel to show `label`, `hint` and `current` in the page language (`vars` fill `current`). */
  keys: { label: Key; hint: Key; current?: Key };
  vars?: Record<string, string | number>;
  /** Length bar for text checks: value and the recommended maximum. */
  length?: { value: number; max: number };
  /** Field the AI can rewrite. */
  fix?: "title" | "description" | "slug";
};

export type SeoInput = {
  title: string;
  /** undefined: the collection has no description field. */
  description?: string;
  slug: string;
  body: string;
  /** undefined: no tags field. */
  tags?: string[];
  /** undefined: no field of that kind. */
  ogImage?: unknown;
  canonical?: unknown;
  updated?: unknown;
  siteHost?: string | null;
  /** Theme file that emits JSON-LD (null: none found), or true when the entry has its own schema field. undefined: unknown. */
  structuredData?: string | boolean | null;
  now?: number;
};

/** Markdown without code, images, link targets and HTML tags. */
export const plainText = (md: string) =>
  md
    .replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s*(import|export)\s.*$/gm, " ");

export const countWords = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

const withoutCode = (md: string) => md.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, " ").replace(/`[^`]*`/g, " ");

export const linksOf = (md: string, siteHost?: string | null) => {
  const text = withoutCode(md);
  const urls = [
    ...[...text.matchAll(/(?<!!)\[[^\]]*\]\(\s*<?([^)\s>]+)/g)].map((m) => m[1]),
    ...[...text.matchAll(/<a\s[^>]*href=["']([^"']+)["']/gi)].map((m) => m[1]),
    ...[...text.matchAll(/<(https?:\/\/[^>\s]+)>/g)].map((m) => m[1]),
  ].filter((u) => !/^(mailto|tel):/i.test(u));
  const external = urls.filter((u) => {
    if (!/^[a-z]+:\/\//i.test(u) && !u.startsWith("//")) return false;
    try {
      return new URL(u, "https://x").hostname.replace(/^www\./, "") !== siteHost?.replace(/^www\./, "");
    } catch {
      return true;
    }
  }).length;
  return { total: urls.length, internal: urls.length - external, external };
};

export const imagesOf = (md: string) => {
  const text = withoutCode(md);
  const alts = [
    ...[...text.matchAll(/!\[([^\]]*)\]\(/g)].map((m) => m[1]),
    ...[...text.matchAll(/<img\s[^>]*>/gi)].map((m) => /alt=["']([^"']*)["']/i.exec(m[0])?.[1] ?? ""),
  ];
  return { total: alts.length, withAlt: alts.filter((a) => a.trim()).length };
};

const lengthCheck = (label: "Title" | "Description", value: string, min: number, max: number, hint: string, keys: Check["keys"]): Check => ({
  label,
  keys,
  fix: label === "Title" ? "title" : "description",
  hint,
  current: value || undefined,
  length: { value: value.length, max },
  status: !value.trim() ? "issue" : value.length >= min && value.length <= max ? "good" : "improve",
});

const present = (v: unknown) => v != null && v !== "" && !(Array.isArray(v) && !v.length);

export function analyze(input: SeoInput) {
  const text = plainText(input.body);
  const words = countWords(text);
  const links = linksOf(input.body, input.siteHost);
  const images = imagesOf(input.body);
  const lower = ` ${text.toLowerCase().replace(/\s+/g, " ")} `;

  const checks: Check[] = [
    lengthCheck("Title", input.title, 50, 60, "Meta title should be between 50–60 characters.", { label: "seo.kind.title", hint: "editor.hint.title" }),
    input.description === undefined
      ? { label: "Description", status: "na", hint: "Add a description field to the collection for the meta description.", keys: { label: "seo.kind.description", hint: "editor.hint.descriptionNa" } }
      : lengthCheck("Description", input.description, 50, 160, "Meta description should be 50–160 characters.", { label: "seo.kind.description", hint: "editor.hint.description" }),
    {
      label: "Slug",
      fix: "slug",
      current: input.slug || undefined,
      status: !input.slug ? "issue" : input.slug.length <= 75 && /^[a-z0-9]+(?:[-/][a-z0-9]+)*$/.test(input.slug) ? "good" : "improve",
      hint: "Short, lowercase words joined by hyphens.",
      keys: { label: "editor.check.slug", hint: "editor.hint.slug" },
    },
    { label: "Content", current: `${words} words`, status: !words ? "issue" : words >= 300 ? "good" : "improve", hint: "Content should have at least 300 words.", keys: { label: "editor.check.content", hint: "editor.hint.content", current: words === 1 ? "editor.cur.word" : "editor.cur.words" }, vars: { n: words } },
    {
      label: "Headings",
      status: /^#\s/m.test(withoutCode(input.body)) ? "improve" : words < 300 || /^#{2,6}\s/m.test(withoutCode(input.body)) ? "good" : "improve",
      hint: "The title is the page's H1; split longer content with ## subheadings.",
      keys: { label: "editor.check.headings", hint: "editor.hint.headings" },
    },
  ];

  if (!input.tags?.length || !words) checks.push({ label: "Tags", status: "na", hint: "Keyword density should be 0.5–3% for each keyword.", keys: { label: "editor.check.tags", hint: "editor.hint.tags" } });
  else {
    const density = input.tags.map((tag) => {
      const phrase = tag.toLowerCase().replace(/[-_]+/g, " ").trim();
      const hits = lower.split(` ${phrase} `).length - 1;
      return { tag, pct: (hits * phrase.split(" ").length * 100) / words };
    });
    checks.push({
      label: "Tags",
      current: density.map((d) => `${d.tag}: ${d.pct.toFixed(1)}%`).join(", "),
      status: density.every((d) => d.pct >= 0.5 && d.pct <= 3) ? "good" : "improve",
      hint: "Keyword density should be 0.5–3% for each keyword.",
      keys: { label: "editor.check.tags", hint: "editor.hint.tags" },
    });
  }

  checks.push(
    images.total
      ? {
          label: "Image Alt Text",
          current: `${images.withAlt} of ${images.total} images have alt text`,
          status: images.withAlt / images.total >= 0.9 ? "good" : "improve",
          hint: "All images should have descriptive alt text for accessibility and SEO. Aim for 90%+ coverage.",
          keys: { label: "editor.check.alt", hint: "editor.hint.alt", current: images.total === 1 ? "editor.cur.altOne" : "editor.cur.alt" },
          vars: { done: images.withAlt, total: images.total },
        }
      : { label: "Image Alt Text", status: "na", hint: "All images should have descriptive alt text for accessibility and SEO.", keys: { label: "editor.check.alt", hint: "editor.hint.altNa" } },
    {
      label: "Internal Links",
      current: `${links.internal} internal, ${links.external} external`,
      status: links.internal ? "good" : "improve",
      hint: "Link to related pages on your site.",
      keys: { label: "editor.seo.internalLinks", hint: "editor.hint.internalLinks", current: "editor.cur.links" },
      vars: { internal: links.internal, external: links.external },
    },
    { label: "Open Graph Image", status: present(input.ogImage) ? "good" : "na", hint: "An OG image makes shared links stand out.", keys: { label: "editor.check.og", hint: "editor.hint.og" } },
    input.structuredData === undefined
      ? { label: "Structured Data", status: "na", hint: "Include JSON-LD schema for better SERP enhancements.", keys: { label: "seo.kind.schema", hint: "editor.hint.schemaNa" } }
      : {
          label: "Structured Data",
          current: input.structuredData === true ? "Set in this entry" : input.structuredData ? `JSON-LD in ${input.structuredData}` : "No JSON-LD found in the theme",
          status: input.structuredData ? "good" : "improve",
          hint: "Include JSON-LD schema (e.g. Article, FAQPage) for better SERP enhancements.",
          keys: { label: "seo.kind.schema", hint: "editor.hint.schema", current: input.structuredData === true ? "editor.cur.schemaEntry" : input.structuredData ? "editor.cur.schemaFile" : "editor.cur.schemaNone" },
          vars: { file: typeof input.structuredData === "string" ? input.structuredData : "" },
        },
    { label: "Canonical URL", status: present(input.canonical) ? "good" : "na", hint: "A canonical URL helps prevent duplicate content issues.", keys: { label: "editor.check.canonical", hint: "editor.hint.canonical" } },
  );

  const updated = present(input.updated) ? new Date(String(input.updated)).getTime() : NaN;
  checks.push(
    Number.isNaN(updated)
      ? { label: "Last Updated", status: "na", hint: "Content should be updated at least once per year.", keys: { label: "editor.check.updated", hint: "editor.hint.updated" } }
      : {
          label: "Last Updated",
          current: new Date(updated).toISOString().slice(0, 10),
          status: (input.now ?? Date.now()) - updated <= 365 * 864e5 ? "good" : "improve",
          hint: "Content should be updated at least once per year.",
          keys: { label: "editor.check.updated", hint: "editor.hint.updated" },
        },
  );

  const scored = checks.filter((c) => c.status !== "na");
  const score = scored.length ? Math.round((100 * scored.reduce((s, c) => s + (c.status === "good" ? 1 : c.status === "improve" ? 0.5 : 0), 0)) / scored.length) : 0;
  return { checks, score, words, readingMinutes: Math.max(1, Math.round(words / 200)), links };
}
