/** Pieces the Gitupcms SEO screens share. */
import { AlertOctagon, AlertTriangle, Info } from "lucide-react";
import type { Finding, Severity } from "@/lib/seo/checks";
import type { Change } from "@/lib/seo/store";

export const SEVERITY: Record<Severity, { label: string; icon: typeof Info; tone: string }> = {
  critical: { label: "Critical", icon: AlertOctagon, tone: "text-destructive" },
  warning: { label: "Warning", icon: AlertTriangle, tone: "text-amber-600 dark:text-amber-400" },
  suggestion: { label: "Suggestion", icon: Info, tone: "text-sky-600 dark:text-sky-400" },
};
export const KIND: Record<Change["kind"], string> = { title: "Title", description: "Description", ogImage: "Share image", schema: "Structured data", keyword: "Focus keyword", alt: "Alt text", robots: "robots.txt", llms: "llms.txt", sitemap: "Sitemap", redirect: "Redirect" };
export const path = (url: string | null) => (url ? decodeURI(new URL(url).pathname) : "Site");
/** What a change is about: its page, or the image / old address. */
export const where = (c: Change) => (c.kind === "alt" || c.kind === "redirect" ? path(c.target) : path(c.url));
export const when = (t: number) => new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(t);
export const card = "rounded-lg border";

/** Findings grouped by what they are, worst first. */
export const groupsOf = (findings: Finding[]) => {
  const order = { critical: 0, warning: 1, suggestion: 2 };
  const by = new Map<string, Finding[]>();
  for (const f of findings) by.set(f.code, [...(by.get(f.code) ?? []), f]);
  return [...by.values()].sort((a, b) => order[a[0].severity] - order[b[0].severity] || b.length - a.length);
};
