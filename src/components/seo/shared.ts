/** Pieces the Gitupcms Marketing screens share. */
import { AlertOctagon, AlertTriangle, Info } from "lucide-react";
import type { Finding, Severity } from "@/lib/seo/checks";
import type { Change } from "@/lib/seo/store";
import { t, type Key } from "@/lib/i18n-react";

/** Labels are keys, resolved with `t()` at render. */
export const SEVERITY: Record<Severity, { labelKey: Key; icon: typeof Info; tone: string }> = {
  critical: { labelKey: "seo.sev.critical", icon: AlertOctagon, tone: "text-destructive" },
  warning: { labelKey: "seo.sev.warning", icon: AlertTriangle, tone: "text-amber-600 dark:text-amber-400" },
  suggestion: { labelKey: "seo.sev.suggestion", icon: Info, tone: "text-sky-600 dark:text-sky-400" },
};
/** A change kind's label, in the page language. */
export const KIND = (kind: Change["kind"]) => t(`seo.kind.${kind}` as Key);
export const path = (url: string | null) => (url ? decodeURI(new URL(url).pathname) : t("seo.site"));
/** What a change is about: its page, or the image / old address. */
export const where = (c: Change) => (c.kind === "alt" || c.kind === "redirect" ? path(c.target) : path(c.url));
export const when = (t: number) => new Intl.DateTimeFormat(document.documentElement.lang || "en", { dateStyle: "medium", timeStyle: "short" }).format(t);
export const card = "rounded-lg border";

/** Findings grouped by what they are, worst first. */
export const groupsOf = (findings: Finding[]) => {
  const order = { critical: 0, warning: 1, suggestion: 2 };
  const by = new Map<string, Finding[]>();
  for (const f of findings) by.set(f.code, [...(by.get(f.code) ?? []), f]);
  return [...by.values()].sort((a, b) => order[a[0].severity] - order[b[0].severity] || b.length - a.length);
};
