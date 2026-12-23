/** The rows of a collection's list: made on the server from the repo, and in the browser from the AI Editor's unpublished files. */
import { collectionFiles, extensionOf, formatFor, type Collection } from "./detect.ts";
import { parse } from "./serialization.ts";

export type Row = {
  slug: string;
  path: string;
  sha: string;
  title: string;
  /** null when the collection has no draft field. */
  draft: boolean | null;
  date: string | null;
  modified: string | null;
  error: string | null;
  data: Record<string, unknown>;
  excerpt: string;
  /** Has changes waiting for review. */
  review?: boolean;
  /** Applied in the AI Editor, not published: a file the repo doesn't have yet, or a changed one. */
  staged?: "new" | "changed";
};
export type RowSource = Pick<Collection, "path" | "pattern" | "primary" | "fields">;

// Markdown to a short plain-text excerpt for the preview panel.
const excerptOf = (body: unknown) =>
  typeof body === "string"
    ? body
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/<[^>]+>|!\[[^\]]*\]\([^)]*\)/g, " ")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
        .replace(/[*_`~]/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, 600)
    : "";

export const dateFieldOf = (fields: Collection["fields"]) => fields.find((f) => f.type === "date")?.name ?? null;

export const toRow = (e: { path: string; slug: string; sha: string; data: Record<string, any>; error: string | null }, { primary, fields }: RowSource): Row => {
  const { body, ...data } = e.data;
  const date = dateFieldOf(fields);
  return {
    slug: e.slug,
    path: e.path,
    sha: e.sha,
    title: String(data[primary] || e.slug),
    draft: fields.some((f) => f.name === "draft" && f.type === "boolean") ? data.draft === true : null,
    date: date && data[date] != null ? String(data[date] instanceof Date ? data[date].toISOString() : data[date]) : null,
    modified: null,
    error: e.error,
    // Dates and other YAML values become plain JSON for the island.
    data: JSON.parse(JSON.stringify(data)),
    excerpt: excerptOf(body),
  };
};

/** `rows` with the unpublished files (path → content) on top: new ones first, changed ones in their place. */
export const withStaged = (rows: Row[], staged: Record<string, string>, source: RowSource): Row[] => {
  const files = collectionFiles(Object.keys(staged).map((path) => ({ path, type: "blob" as const, sha: "" })), source);
  if (!files.length) return rows;
  const changed = new Map(
    files.map(({ path }) => {
      const old = rows.find((r) => r.path === path);
      let data: Record<string, any> = {};
      let error: string | null = null;
      try {
        data = parse(staged[path], formatFor(extensionOf(path)));
      } catch (e: any) {
        error = e.message;
      }
      const row = toRow({ path, slug: path.slice(source.path.length + 1), sha: old?.sha ?? "", data, error }, source);
      return [path, { ...row, modified: old?.modified ?? null, review: old?.review, staged: old ? "changed" : "new" } as Row];
    }),
  );
  return [...[...changed.values()].filter((r) => r.staged === "new"), ...rows.map((r) => changed.get(r.path) ?? r)];
};
