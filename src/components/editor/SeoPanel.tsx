import { useMemo, useState } from "react";
import { CircleCheck, CircleMinus, CircleX, FileText, Info, Link2, Search, Sparkles, TriangleAlert, ChevronDown } from "lucide-react";
import type { Collection } from "@/lib/detect";
import { analyze, type Check, type CheckStatus } from "./seo";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible/react";
import { $values } from "./store";
import { inputClass } from "@/components/ui/island";
import { t, type Key } from "@/lib/i18n-react";

const pick = (collection: Collection, re: RegExp, types?: string[]) =>
  collection.fields.find((f) => re.test(f.name) && (!types || types.includes(f.type)))?.name;

/** Finds the SEO-relevant fields by name and runs the checks on the current values. */
/** Text of every string value except the given keys; stands in for the body of JSON/YAML entries. */
const textOf = (value: unknown, skip: Set<string>): string =>
  typeof value === "string"
    ? /^(\.{0,2}\/|https?:|#)|\.(png|jpe?g|gif|webp|avif|svg)$/i.test(value) ? "" : value
    : Array.isArray(value)
      ? value.map((v) => textOf(v, skip)).join("\n\n")
      : value && typeof value === "object"
        ? Object.entries(value).filter(([k]) => !skip.has(k)).map(([, v]) => textOf(v, skip)).join("\n\n")
        : "";

export function useSeo(collection: Collection, values: Record<string, any>, filename: string, siteUrl: string | null, structuredData?: string | null) {
  const fields = useMemo(
    () => ({
      description: pick(collection, /^(description|summary|excerpt|meta_?description)$/i, ["string", "text"]),
      slug: pick(collection, /^(slug|url_?slug)$/i, ["string"]),
      tags: pick(collection, /^(tags|keywords)$/i, ["list"]),
      og: pick(collection, /^(og_?image|image|cover(_?image)?|hero(_?image)?|thumbnail)$/i),
      canonical: pick(collection, /^canonical(_?url)?$/i),
      modified: pick(collection, /^(mod_?datetime|updated(_?(date|at))?|last_?modified)$/i),
      published: pick(collection, /^(pub_?datetime|pub_?date|publish(ed)?_?(date|at)?|date)$/i),
      body: collection.fields.find((f) => f.type === "markdown")?.name,
      schema: pick(collection, /^(schema|json_?ld|structured_?data)$/i),
    }),
    [collection],
  );
  const host = siteUrl ? new URL(siteUrl).hostname : null;
  const fileSlug = filename.replace(/\.[^.]+$/, "").split("/").pop() ?? "";
  const slug = fields.slug ? String(values[fields.slug] ?? "") : fileSlug;
  const result = useMemo(
    () =>
      analyze({
        title: String(values[collection.primary] ?? ""),
        description: fields.description ? String(values[fields.description] ?? "") : undefined,
        slug,
        body: fields.body ? String(values[fields.body] ?? "") : textOf(values, new Set([collection.primary, fields.slug, fields.description, fields.tags].filter(Boolean) as string[])),
        tags: fields.tags ? (Array.isArray(values[fields.tags]) ? values[fields.tags].map(String) : []) : undefined,
        ogImage: fields.og ? values[fields.og] : undefined,
        canonical: fields.canonical ? values[fields.canonical] : undefined,
        updated: (fields.modified && values[fields.modified]) || (fields.published && values[fields.published]) || undefined,
        siteHost: host,
        structuredData: fields.schema && values[fields.schema] ? true : structuredData,
      }),
    [values, slug, fields, host, structuredData],
  );
  return { fields, host, slug, result, primary: collection.primary };
}

export type Seo = ReturnType<typeof useSeo>;

export const scoreTone = (score: number) =>
  score >= 80 ? "bg-green-500/15 text-green-600 dark:text-green-400" : score >= 50 ? "bg-amber-500/15 text-amber-600 dark:text-amber-400" : "bg-red-500/15 text-red-600 dark:text-red-400";

const GROUPS: { status: CheckStatus; label: Key; icon: typeof CircleCheck; tone: string; empty: Key }[] = [
  { status: "good", label: "editor.seo.good", icon: CircleCheck, tone: "border-green-500/30 bg-green-500/5 [&>summary]:bg-green-500/10 [&>summary_svg:first-child]:text-green-500", empty: "editor.seo.goodEmpty" },
  { status: "improve", label: "editor.seo.improve", icon: TriangleAlert, tone: "border-amber-500/30 bg-amber-500/5 [&>summary]:bg-amber-500/10 [&>summary_svg:first-child]:text-amber-500", empty: "editor.seo.improveEmpty" },
  { status: "issue", label: "editor.seo.issue", icon: CircleX, tone: "border-red-500/30 bg-red-500/5 [&>summary]:bg-red-500/10 [&>summary_svg:first-child]:text-red-500", empty: "editor.seo.issueEmpty" },
  { status: "na", label: "editor.seo.na", icon: CircleMinus, tone: "[&>summary_svg:first-child]:text-muted-foreground", empty: "editor.seo.naEmpty" },
];
const BAR: Record<CheckStatus, string> = { good: "bg-green-500", improve: "bg-amber-500", issue: "bg-red-500", na: "bg-muted-foreground" };

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function Counter({ value, max, good }: { value: number; max: number; good: boolean }) {
  return <span className={`rounded-full border px-2 text-xs tabular-nums ${good ? "border-green-500/40 text-green-600 dark:text-green-400" : "text-muted-foreground"}`}>{value}/{max}</span>;
}

function CheckItem({ check, onFix }: { check: Check; onFix?: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hint = t(check.keys.hint);
  return (
    <div className="grid grid-cols-1 gap-1.5 border-b px-4 py-3 text-sm last:border-b-0">
      <div className="flex items-center justify-between gap-2 font-medium">
        {t(check.keys.label)}
        <span title={hint} aria-label={hint} className="text-muted-foreground"><Info className="size-3.5" /></span>
      </div>
      {check.current && (
        <div className="grid grid-cols-1 gap-0.5">
          <span className="text-muted-foreground text-xs">{t("editor.seo.current")}</span>
          <span className="break-words">{check.keys.current ? t(check.keys.current, check.vars) : check.current}</span>
        </div>
      )}
      {check.length && (
        <div className="grid grid-cols-1 gap-1">
          <span className="text-muted-foreground text-xs">{t(check.length.value === 1 ? "editor.seo.lengthOne" : "editor.seo.length", { n: check.length.value })}</span>
          <div className="bg-muted h-1.5 overflow-hidden rounded-full">
            <div className={`h-full rounded-full ${BAR[check.status]}`} style={{ width: `${Math.min(100, (100 * check.length.value) / check.length.max)}%` }} />
          </div>
        </div>
      )}
      <div className="border-l-2 py-0.5 pl-3">
        <span className="text-muted-foreground text-xs">{t("editor.seo.recommendation")}</span>
        <p className="text-muted-foreground text-xs italic">{hint}</p>
      </div>
      {onFix && check.status !== "good" && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            className="hover:bg-muted inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs font-medium disabled:opacity-60"
            onClick={async () => {
              setBusy(true);
              setError("");
              await onFix().catch((e) => setError(e.message));
              setBusy(false);
            }}
          >
            <Sparkles className={`size-3.5 ${busy ? "animate-pulse" : ""}`} /> {busy ? t("editor.seo.writing") : t("seo.fixWithAi")}
          </button>
          {error && <span role="alert" className="text-destructive text-xs">{error}</span>}
        </div>
      )}
    </div>
  );
}

function Section({ title, icon: Icon, count, className = "", children }: { title: string; icon: typeof CircleCheck; count?: number; className?: string; children: React.ReactNode }) {
  return (
    <Collapsible className={`overflow-hidden rounded-lg border ${className}`}>
      <CollapsibleTrigger className="focus-visible:ring-ring/50 flex w-full cursor-pointer items-center gap-2 rounded-lg px-4 py-3 text-left text-sm font-medium outline-none focus-visible:ring-3 [&[aria-expanded=true]>svg:last-child]:rotate-180">
        <Icon className="size-4" />
        <span className="flex-1">{title}</span>
        {count !== undefined && <span className="bg-muted rounded-full px-2 text-xs tabular-nums">{count}</span>}
        <ChevronDown className="text-muted-foreground size-4 transition-transform" />
      </CollapsibleTrigger>
      <CollapsibleContent animation="slide"><div className="border-t">{children}</div></CollapsibleContent>
    </Collapsible>
  );
}

/** Search preview, editable title/slug/description, grouped checks and content stats. */
export function SeoPanel({ seo, readOnly, aiApi }: { seo: Seo; readOnly?: boolean; /** Set when AI is configured. */ aiApi?: string }) {
  const { fields, host, slug, result, primary } = seo;
  const values = $values.get();
  // Where each AI suggestion goes; slugs from filenames are not renamed.
  const target = { title: primary, description: fields.description, slug: fields.slug };
  const fixer = (check: Check) => {
    const key = check.fix && target[check.fix];
    if (!aiApi || readOnly || !key) return undefined;
    return async () => {
      const v = $values.get();
      const res = await fetch(`${aiApi}/ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: check.fix,
          title: String(v[primary] ?? ""),
          description: fields.description ? String(v[fields.description] ?? "") : "",
          slug,
          body: fields.body ? String(v[fields.body] ?? "") : textOf(v, new Set([primary])),
        }),
      });
      const json = await res.json().catch(() => ({ error: t("members.unexpected") }));
      if (!res.ok) throw new Error(json.error);
      $values.setKey(key, json.data.text);
    };
  };
  const title = String(values[primary] ?? "");
  const description = fields.description ? String(values[fields.description] ?? "") : "";
  const byLabel = Object.fromEntries(result.checks.map((c) => [c.label, c]));
  // `check` is the English check label the field belongs to.
  const textField = (id: string, check: string, label: Key, value: string, max: number, onChange?: (v: string) => void, note?: string) => (
    <div className="grid grid-cols-1 gap-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-medium">{t(label)}</label>
        <Counter value={value.length} max={max} good={byLabel[check]?.status === "good"} />
      </div>
      <textarea id={id} rows={3} className={`${inputClass} resize-none py-2`} value={value} readOnly={readOnly || !onChange} onChange={(e) => onChange?.(e.target.value.replace(/\n/g, " "))} />
      {note && <span className="text-muted-foreground text-xs">{note}</span>}
    </div>
  );

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <div className="flex items-center justify-between pr-10">
        <h2 className="text-sm font-semibold">SEO</h2>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${scoreTone(result.score)}`}>
          {result.score} · {t(result.score >= 80 ? "editor.seo.scoreGood" : result.score >= 50 ? "editor.seo.scoreFair" : "editor.seo.scorePoor")}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 rounded-lg border p-4">
        <span className="text-muted-foreground flex items-center gap-2 text-sm"><Search className="size-4" /> {t("editor.seo.searchPreview")}</span>
        <div className="flex items-center gap-2">
          <span className="bg-muted grid size-7 place-items-center rounded-full text-xs font-medium uppercase">{(host ?? "s")[0]}</span>
          <div className="min-w-0 text-xs leading-tight">
            <div className="truncate">{host ?? "your-site.com"}</div>
            <div className="text-muted-foreground truncate">› {slug || "…"}</div>
          </div>
        </div>
        <span className="text-base leading-snug font-medium break-words text-blue-600 dark:text-blue-400">{truncate(title || t("editor.seo.untitled"), 60)}</span>
        <p className="text-muted-foreground line-clamp-2 text-sm">{truncate(description || t("editor.seo.addDescription"), 160)}</p>
      </div>

      {textField("seo-title", "Title", "seo.kind.title", title, 60, (v) => $values.setKey(primary, v))}
      {textField("seo-slug", "Slug", "editor.check.slug", slug, 100, fields.slug ? (v) => $values.setKey(fields.slug!, v) : undefined, fields.slug ? undefined : t("editor.seo.fromFilename"))}
      {fields.description && textField("seo-description", "Description", "seo.kind.description", description, 160, (v) => $values.setKey(fields.description!, v))}

      <div className="grid grid-cols-1 gap-2">
        <h3 className="text-sm font-medium">{t("editor.seo.status")}</h3>
        {GROUPS.map((g) => {
          const checks = result.checks.filter((c) => c.status === g.status);
          return (
            <Section key={g.status} title={t(g.label)} icon={g.icon} count={checks.length} className={g.tone}>
              {checks.length ? checks.map((c) => <CheckItem key={c.label} check={c} onFix={fixer(c)} />) : <p className="text-muted-foreground py-6 text-center text-sm">{t(g.empty)}</p>}
            </Section>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-2">
        <h3 className="text-sm font-medium">{t("editor.seo.insights")}</h3>
        <Section title={t("editor.seo.contentAnalysis")} icon={FileText}>
          <dl className="grid grid-cols-1 gap-2 p-4 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">{t("editor.seo.wordCount")}</dt><dd className="tabular-nums">{result.words}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">{t("editor.seo.readingTime")}</dt><dd>{t("editor.seo.minRead", { n: result.readingMinutes })}</dd></div>
          </dl>
        </Section>
        <Section title={t("editor.seo.linkAnalysis")} icon={Link2}>
          <dl className="grid grid-cols-1 gap-2 p-4 text-sm">
            {([["editor.seo.totalLinks", result.links.total, "bg-muted"], ["editor.seo.internalLinks", result.links.internal, "bg-green-500/15 text-green-600 dark:text-green-400"], ["editor.seo.externalLinks", result.links.external, "bg-blue-500/15 text-blue-600 dark:text-blue-400"]] as const).map(([label, n, tone]) => (
              <div key={label} className="flex items-center justify-between"><dt className="text-muted-foreground">{t(label)}</dt><dd className={`rounded-md px-2 tabular-nums ${tone}`}>{n}</dd></div>
            ))}
          </dl>
        </Section>
      </div>
    </div>
  );
}
