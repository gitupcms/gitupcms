/**
 * Per-site settings that have no place in the Astro project: sitemap URL,
 * media libraries and the publishing flow. Everything Astro owns (collections,
 * site, i18n) is edited in the repo instead (see configedit.ts).
 */

import { db } from "./db.ts";
import { HttpError } from "./github.ts";

/** How an uploaded file is written into entries. */
export type LinkStyle = "site" | "relative" | "cdn" | "custom";

export type MediaLibrary = {
  key: string;
  name: string;
  /**
   * "repo": files committed to the repository; "url": files hosted elsewhere, entries
   * store their full URL; else the key of a workspace integration (R2/S3).
   */
  source: "repo" | "url" | { integration: string };
  /** Repo folder, or key prefix in the bucket. */
  path: string;
  /** Integration libraries only. */
  bucket?: string;
  link: LinkStyle;
  /** URL prefix for "cdn" and "custom" links, the public URL of a bucket, or the allowed URL prefix of "url" libraries (empty: any). */
  base: string;
  /** Upload limits; 0 / empty means no limit. */
  maxSizeMb: number;
  types: string[];
};

/** `preview`: URL template of preview deployments ({branch}, {number}); empty means detect from GitHub. */
export type Publishing = { mode: "direct" | "review"; requireApproval: boolean; preview: string };

/** Names shown in the CMS; Astro collections have none of their own. */
export type CollectionLabels = Record<string, { label?: string; description?: string }>;

export type SiteConfig = { sitemap: string | null; labels: CollectionLabels; libraries: MediaLibrary[]; defaultLibrary: string | null; publishing: Publishing };

db.exec(`CREATE TABLE IF NOT EXISTS site_config (
  owner TEXT NOT NULL COLLATE NOCASE,
  repo TEXT NOT NULL COLLATE NOCASE,
  data TEXT NOT NULL,
  PRIMARY KEY (owner, repo)
)`);

const getRow = db.prepare("SELECT data FROM site_config WHERE owner = ? AND repo = ?");
const putRow = db.prepare("INSERT INTO site_config (owner, repo, data) VALUES (?, ?, ?) ON CONFLICT (owner, repo) DO UPDATE SET data = excluded.data");

export const DEFAULT_CONFIG: SiteConfig = { sitemap: null, labels: {}, libraries: [], defaultLibrary: null, publishing: { mode: "direct", requireApproval: false, preview: "" } };

export const getSiteConfig = (owner: string, repo: string): SiteConfig => {
  const row = getRow.get(owner, repo) as { data: string } | undefined;
  if (!row) return structuredClone(DEFAULT_CONFIG);
  const saved = JSON.parse(row.data);
  return { ...DEFAULT_CONFIG, ...saved, publishing: { ...DEFAULT_CONFIG.publishing, ...saved.publishing } };
};

export const saveSiteConfig = (owner: string, repo: string, config: SiteConfig) => putRow.run(owner, repo, JSON.stringify(config));

const KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;
const LINKS: LinkStyle[] = ["site", "relative", "cdn", "custom"];

const httpsUrl = (value: unknown, what: string) => {
  if (value == null || value === "") return null;
  try {
    const url = new URL(String(value));
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch {}
  throw new HttpError(`${what} must be an http(s) URL.`, 400);
};

/** An http(s) URL once {branch} and {number} are filled in. */
const previewTemplate = (value: unknown) => {
  const template = String(value ?? "").trim();
  if (template) httpsUrl(template.replaceAll("{branch}", "x").replaceAll("{number}", "1"), "The preview URL");
  return template;
};

/** Validates settings sent by the dialog. `integrations`: keys of the workspace's integrations. */
export const parseSiteConfig = (input: any, integrations: string[]): SiteConfig => {
  const libraries: MediaLibrary[] = (Array.isArray(input?.libraries) ? input.libraries : []).map((l: any) => {
    const key = String(l?.key ?? "");
    if (!KEY.test(key)) throw new HttpError(`Library key "${key}" must be lowercase letters, numbers and dashes.`, 400);
    const external = l?.source === "url";
    const integration = l?.source === "repo" || external ? null : String(l?.source?.integration ?? "");
    if (integration !== null && !integrations.includes(integration)) throw new HttpError(`Integration "${integration}" not found in this workspace.`, 400);
    const path = String(l?.path ?? "").replace(/^\/+|\/+$/g, "");
    if (path.split("/").some((s) => s === ".." || s === ".")) throw new HttpError("Invalid storage path.", 400);
    if (integration === null && !external && !path) throw new HttpError("Repository media needs a storage path.", 400);
    const bucket = integration === null ? undefined : String(l?.bucket ?? "").trim();
    if (bucket !== undefined && !/^[a-z0-9][a-z0-9.-]{1,62}$/.test(bucket)) throw new HttpError(`"${l?.name || key}" needs a valid bucket name.`, 400);
    const link: LinkStyle = external ? "cdn" : LINKS.includes(l?.link) ? l.link : "site";
    const base = link === "custom" ? String(l?.base ?? "").trim() : (httpsUrl(l?.base, "The media URL") ?? "");
    if ((link === "cdn" || link === "custom" || integration !== null) && !external && !base) throw new HttpError(`"${l?.name || key}" needs a URL for its links.`, 400);
    const maxSizeMb = Math.max(0, Number(l?.maxSizeMb) || 0);
    const types = (Array.isArray(l?.types) ? l.types : []).map((t: unknown) => String(t).toLowerCase().replace(/^\./, "")).filter((t: string) => /^[a-z0-9]{1,8}$/.test(t));
    return { key, name: String(l?.name || key).slice(0, 80), source: external ? "url" : integration === null ? "repo" : { integration }, path: external ? "" : path, bucket, link, base, maxSizeMb, types };
  });
  if (new Set(libraries.map((l) => l.key)).size !== libraries.length) throw new HttpError("Library keys must be unique.", 400);
  const defaultLibrary = libraries.some((l) => l.key === input?.defaultLibrary) ? input.defaultLibrary : (libraries[0]?.key ?? null);
  return {
    sitemap: httpsUrl(input?.sitemap, "The sitemap"),
    labels: Object.fromEntries(
      Object.entries(input?.labels && typeof input.labels === "object" ? input.labels : {})
        .filter(([name]) => /^[A-Za-z][\w-]{0,63}$/.test(name))
        .map(([name, l]: [string, any]) => [name, { label: String(l?.label ?? "").trim().slice(0, 80) || undefined, description: String(l?.description ?? "").trim().slice(0, 300) || undefined }]),
    ),
    libraries,
    defaultLibrary,
    publishing: {
      mode: input?.publishing?.mode === "review" ? "review" : "direct",
      requireApproval: Boolean(input?.publishing?.requireApproval),
      preview: previewTemplate(input?.publishing?.preview),
    },
  };
};

