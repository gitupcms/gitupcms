import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Calendar, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Clock, ExternalLink, FileText, List, Pencil, Plus, Search, SlidersHorizontal, Table as TableIcon, Trash2, X } from "lucide-react";
import { layerStagedFiles } from "@/components/visual/staged";
import { loadStaged, stagedKeyOf } from "@/components/visual/stagedStore";
import type { Field } from "@/lib/detect";
import { withStaged, type Row, type RowSource } from "@/lib/rows";
import { toRepoPath } from "@/components/editor/paths";
import { button, sectionLabel } from "@/components/ui/island";
import { t, type Key } from "@/lib/i18n-react";
import { timeAgo } from "@/lib/time";

type Props = {
  api: string;
  /** `/owner/repo/branch/collection/name` */
  base: string;
  collection: string;
  label: string;
  fields: Field[];
  primary: string;
  dateField: string | null;
  source: Pick<RowSource, "path" | "pattern">;
  rows: Row[];
  canEdit: boolean;
  githubBlob: string;
};

const PAGE_SIZE = 20;
type Status = "" | "published" | "draft";
type Sort = "date" | "modified" | "title";

const singularOf = (label: string) => (/ies$/i.test(label) ? label.slice(0, -3) + "y" : /s$/i.test(label) ? label.slice(0, -1) : label);
const relative = (iso: string | null) => (iso ? timeAgo(iso, document.documentElement.lang || "en") : "—");
const dateLabel = (value: string | null) => (value ? String(value).slice(0, 10) : "—");
const IMAGE_RE = /\.(png|jpe?g|gif|webp|avif|svg)$/i;

export default function CollectionBrowser({ api, base, collection, label, fields, primary, dateField, source, rows: published, canEdit, githubBlob }: Props) {
  // What the AI Editor applied but didn't publish lives in this browser; it changes while this page is open in its frame.
  const [stagedTick, setStagedTick] = useState(0);
  useEffect(() => {
    const changed = (e: StorageEvent) => (e.key === stagedKeyOf(api) || e.key === null) && setStagedTick((n) => n + 1);
    addEventListener("storage", changed);
    return () => removeEventListener("storage", changed);
  }, [api]);
  const rows = useMemo(() => {
    const files = layerStagedFiles(Object.values(loadStaged(stagedKeyOf(api))).map((fs) => fs.filter((f) => !f.binary)), () => "");
    return withStaged(published, files, { ...source, primary, fields });
  }, [published, stagedTick]);
  const singular = singularOf(label);
  const hasDraft = rows.some((r) => r.draft !== null) || fields.some((f) => f.name === "draft" && f.type === "boolean");
  const [view, setView] = useState<"split" | "table">("split");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("");
  const [sort, setSort] = useState<Sort>(dateField ? "date" : "modified");
  const [sortOpen, setSortOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(() => new URL(location.href).searchParams.get("entry"));
  const [busy, setBusy] = useState<Key | null>(null);
  const [error, setError] = useState("");
  const current = rows.find((r) => r.slug === selected);

  const select = (slug: string | null) => {
    setSelected(slug);
    setError("");
    const url = new URL(location.href);
    if (slug) url.searchParams.set("entry", slug);
    else url.searchParams.delete("entry");
    history.replaceState(history.state, "", url);
  };

  const counts = {
    all: rows.length,
    published: rows.filter((r) => r.draft === false).length,
    draft: rows.filter((r) => r.draft === true).length,
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter(
      (r) => (!q || `${r.title} ${r.slug}`.toLowerCase().includes(q)) && (!status || (status === "draft" ? r.draft === true : r.draft === false)),
    );
    const by = {
      date: (a: Row, b: Row) => String(b.date ?? "").localeCompare(String(a.date ?? "")),
      modified: (a: Row, b: Row) => (b.modified ?? "").localeCompare(a.modified ?? ""),
      title: (a: Row, b: Row) => a.title.localeCompare(b.title),
    }[sort];
    // Unpublished new entries stay on top: they are what was just made.
    return list.sort((a, b) => Number(b.staged === "new") - Number(a.staged === "new") || by(a, b));
  }, [rows, query, status, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  const send = async (method: string, body: object, label: Key) => {
    setBusy(label);
    setError("");
    try {
      const res = await fetch(`${api}/entries`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ collection, ...body }) });
      const json = await res.json().catch(() => ({ error: t("members.unexpected") }));
      if (!res.ok) throw new Error(json.error ?? t("media.requestFailed"));
      location.reload();
    } catch (e: any) {
      setError(e.message);
      setBusy(null);
    }
  };
  const togglePublish = (row: Row) => send("PATCH", { slug: row.slug, sha: row.sha, draft: !row.draft }, row.draft ? "collection.publishing" : "collection.unpublishing");
  const remove = (row: Row) => {
    if (!confirm(t("media.deleteConfirm", { name: row.title }))) return;
    select(null);
    void send("DELETE", { slug: row.slug, sha: row.sha }, "media.deleting");
  };

  const newLink = (className: string, text: string) =>
    canEdit && (
      <a href={`${base}/new`} className={className}>
        <Plus /> {text}
      </a>
    );

  const statusIcon = (row: Row) =>
    row.draft === true ? (
      <CircleAlert className="size-3.5 shrink-0 text-amber-500" aria-label={t("collection.draft")} />
    ) : row.draft === false ? (
      <CircleCheck className="size-3.5 shrink-0 text-emerald-500" aria-label={t("collection.published")} />
    ) : null;

  const statusBadge = (row: Row) =>
    row.draft !== null && (
      <span className={`inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium ${row.draft ? "bg-amber-500/15 text-amber-500" : "bg-emerald-500/15 text-emerald-500"}`}>
        {row.draft ? t("collection.draft") : t("collection.published")}
      </span>
    );

  const stagedBadge = <span className="shrink-0 rounded-full bg-blue-500/15 px-1.5 text-[10px] font-medium text-blue-500">{t("collection.staged")}</span>;

  const headerButtons = (
    <div className="flex items-center gap-1">
      <button
        type="button"
        className={button("ghost", "icon")}
        aria-label={view === "split" ? t("collection.tableView") : t("media.listView")}
        title={view === "split" ? t("collection.tableView") : t("media.listView")}
        onClick={() => setView(view === "split" ? "table" : "split")}
      >
        {view === "split" ? <TableIcon /> : <List />}
      </button>
      <button
        type="button"
        className={button(sortOpen ? "outline" : "ghost", "icon")}
        aria-label={t("collection.sort")}
        title={t("collection.sort")}
        aria-pressed={sortOpen}
        onClick={() => setSortOpen(!sortOpen)}
      >
        <SlidersHorizontal />
      </button>
      {canEdit && (
        <a href={`${base}/new`} className={`${button("outline", "icon")} rounded-full shadow-xs`} aria-label={t("collection.create", { name: singular.toLowerCase() })} title={t("collection.create", { name: singular.toLowerCase() })}>
          <Plus />
        </a>
      )}
    </div>
  );

  const sortPanel = sortOpen && (
    <div className="grid gap-1 border-b px-3 py-2">
      <p className={sectionLabel}>{t("media.sortBy")}</p>
      <div className="flex flex-wrap gap-1">
        {([...(dateField ? [["date", dateField]] : []), ["modified", t("media.modified")], ["title", t("media.field.title")]] as [Sort, string][]).map(([id, text]) => (
          <button
            key={id}
            type="button"
            aria-pressed={sort === id}
            onClick={() => setSort(id)}
            className={`h-7 rounded-md border px-2.5 text-[11px] capitalize ${sort === id ? "bg-muted text-foreground ring-primary/40 ring-1" : "text-muted-foreground hover:bg-muted/60"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );

  const search = (
    <div className="relative">
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2" />
      <input
        aria-label={t("collection.search", { name: label.toLowerCase() })}
        placeholder={t("collection.searchPh", { name: label.toLowerCase() })}
        className="h-12 w-full bg-transparent pr-4 pl-11 text-sm outline-none"
        value={query}
        onChange={(e) => reset(setQuery)(e.target.value)}
      />
    </div>
  );

  const tabs = (
    <div className="flex items-center gap-1 overflow-x-auto border-b px-3 py-2">
      {([["", t("media.all"), counts.all], ...(hasDraft ? [["published", t("collection.published"), counts.published], ["draft", t("collection.drafts"), counts.draft]] : [])] as [Status, string, number][]).map(([id, text, count]) => (
        <button
          key={id}
          type="button"
          aria-pressed={status === id}
          onClick={() => reset(setStatus)(id)}
          className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs transition-colors ${status === id ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"}`}
        >
          {text} <span className="text-muted-foreground">({count})</span>
        </button>
      ))}
    </div>
  );

  const pager = (
    <div className="flex items-center gap-1">
      <button type="button" className={`${button("ghost", "icon")} size-7`} aria-label={t("list.prev")} disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
        <ChevronLeft />
      </button>
      <span className="text-muted-foreground text-[10px] whitespace-nowrap tabular-nums">
        {t("collection.pageOf", { n: currentPage, total: pageCount })}
      </span>
      <button type="button" className={`${button("ghost", "icon")} size-7`} aria-label={t("list.next")} disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>
        <ChevronRight />
      </button>
    </div>
  );

  const empty = (
    <div className="grid justify-items-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center">
      <p className="font-medium">{query || status ? t("collection.noMatches") : t("collection.empty", { name: label.toLowerCase() })}</p>
      <p className="text-muted-foreground text-sm">{query || status ? t("collection.tryAnother") : canEdit ? t("collection.createFirst", { name: singular.toLowerCase() }) : ""}</p>
      {!query && !status && newLink(button("primary", "sm"), t("collection.new", { name: singular.toLowerCase() }))}
    </div>
  );

  const listRow = (row: Row) => (
    <li key={row.slug} className="min-w-0">
      <button
        type="button"
        aria-current={row.slug === selected || undefined}
        onClick={() => select(row.slug)}
        className={`flex w-full items-center gap-2 rounded-lg border px-2 py-2 text-left transition-colors ${row.slug === selected ? "border-primary/60 bg-muted" : "border-transparent hover:bg-muted/60"}`}
      >
        <span className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-md">
          <FileText className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{row.title}</span>
            {statusIcon(row)}
            {row.staged && stagedBadge}
            {row.review && <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 text-[10px] font-medium text-amber-500">{t("collection.inReview")}</span>}
            {row.error && <CircleAlert className="text-destructive size-3.5 shrink-0" aria-label={t("collection.parseError")} />}
          </span>
          <span className="text-muted-foreground mt-0.5 flex min-w-0 items-center gap-1 text-[11px]">
            <span className="min-w-0 truncate">{row.slug}</span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">{dateField ? dateLabel(row.date) : relative(row.modified)}</span>
          </span>
        </span>
      </button>
    </li>
  );

  const detail = current ? (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
        <div className="grid min-w-0 gap-1">
          <h2 className="truncate text-xl font-semibold">{current.title}</h2>
          <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1"><Clock className="size-3" /> {relative(current.modified)}</span>
            {dateField && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1"><Calendar className="size-3" /> {dateLabel(current.date)}</span>
              </>
            )}
            {statusBadge(current)}
            {current.staged && stagedBadge}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {canEdit && !current.staged && current.draft !== null && (
            <button type="button" className={button("outline", "sm")} disabled={!!busy} onClick={() => void togglePublish(current)}>
              {current.draft ? <CircleCheck /> : <CircleAlert />} {busy && busy !== "media.deleting" ? t(busy) : current.draft ? t("collection.publish") : t("collection.unpublish")}
            </button>
          )}
          {current.staged !== "new" && (
            <>
              <a href={`${base}/edit/${current.slug}`} className={button("outline", "sm")}>
                <Pencil /> {canEdit ? t("collection.edit") : t("collection.view")}
              </a>
              <a href={`${githubBlob}${current.path}`} target="_blank" rel="noreferrer" className={button("outline", "sm")}>
                <ExternalLink /> GitHub
              </a>
            </>
          )}
          {canEdit && !current.staged && (
            <button type="button" className={button("destructive", "sm")} disabled={!!busy} aria-label={t("collection.deleteName", { name: current.title })} title={t("media.delete")} onClick={() => remove(current)}>
              <Trash2 />
            </button>
          )}
          <button type="button" className={`${button("ghost", "icon")} size-7`} aria-label={t("media.closePreview")} title={t("media.closePreview")} onClick={() => select(null)}>
            <X />
          </button>
        </div>
      </header>
      <div className="min-h-0 min-w-0 overflow-y-auto">
        <div className="grid min-w-0 gap-6 p-5">
          {error && <p className="text-destructive text-sm" role="alert">{error}</p>}
          {current.staged && <p className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-3 text-sm">{t("collection.stagedHint")}</p>}
          {current.error && <p className="text-destructive text-sm" role="alert">{t("collection.parseFailed", { error: current.error })}</p>}
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <Item label={t("collection.file")}><code className="text-xs break-all">{current.path}</code></Item>
            {current.draft !== null && <Item label={t("collection.status")}>{statusBadge(current)}</Item>}
            {fields
              .filter((f) => f.name !== "body" && f.name !== primary && f.name !== "draft")
              .map((f) => (
                <Item key={f.name} label={f.name}>
                  <Value field={f} value={current.data[f.name]} api={api} entryPath={current.path} />
                </Item>
              ))}
          </dl>
          {current.excerpt && (
            <div className="grid gap-2">
              <p className={sectionLabel}>{t("collection.content")}</p>
              <p className="text-muted-foreground rounded-lg border p-4 text-sm leading-relaxed whitespace-pre-line">{current.excerpt}</p>
            </div>
          )}
        </div>
      </div>
    </>
  ) : (
    <div className="grid min-h-[520px] flex-1 place-items-center p-6">
      <div className="grid max-w-sm justify-items-center gap-2 text-center">
        <span className="bg-muted text-muted-foreground grid size-16 place-items-center rounded-full">
          <FileText className="size-6" />
        </span>
        <p className="font-medium">{t("collection.preview", { name: singular })}</p>
        <p className="text-muted-foreground text-sm">{t("collection.selectHint")}</p>
        {newLink(button("outline", "sm"), t("collection.new", { name: singular.toLowerCase() }))}
      </div>
    </div>
  );

  if (view === "table")
    return (
      <div className="bg-card overflow-hidden rounded-xl border">
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <div className="grid gap-0.5">
            <h1 className="text-base font-semibold">{label}</h1>
            <p className="text-muted-foreground text-[11px]">{rows.length} {rows.length === 1 ? singular.toLowerCase() : label.toLowerCase()}</p>
          </div>
          {headerButtons}
        </div>
        <div className="border-b">{search}</div>
        {tabs}
        {sortPanel}
        {filtered.length === 0 ? (
          <div className="p-3">{empty}</div>
        ) : (
          <div className="min-w-0 overflow-hidden">
            <table className="w-full table-fixed text-sm">
              <thead className="text-muted-foreground border-b text-left text-xs">
                <tr>
                  <th className="px-4 py-2 font-medium">{t("media.field.title")}</th>
                  {hasDraft && <th className="w-28 px-4 py-2 font-medium">{t("collection.status")}</th>}
                  <th className="hidden px-4 py-2 font-medium sm:table-cell">{t("collection.file")}</th>
                  {dateField && <th className="w-32 px-4 py-2 font-medium capitalize">{dateField}</th>}
                  <th className="w-36 px-4 py-2 font-medium">{t("media.modified")}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.slug} className="hover:bg-muted/50 border-b last:border-0">
                    <td className="truncate px-4 py-2.5 font-medium">
                      <span className="flex min-w-0 items-center gap-2">
                        {row.staged === "new" ? (
                          <button type="button" className="min-w-0 truncate text-left hover:underline" onClick={() => (select(row.slug), setView("split"))}>{row.title}</button>
                        ) : (
                          <a href={`${base}/edit/${row.slug}`} className="min-w-0 truncate hover:underline">{row.title}</a>
                        )}
                        {row.staged && stagedBadge}
                      </span>
                    </td>
                    {hasDraft && <td className="px-4 py-2.5">{statusBadge(row)}</td>}
                    <td className="text-muted-foreground hidden truncate px-4 py-2.5 sm:table-cell"><code className="block truncate text-xs">{row.slug}</code></td>
                    {dateField && <td className="text-muted-foreground truncate px-4 py-2.5">{dateLabel(row.date)}</td>}
                    <td className="text-muted-foreground truncate px-4 py-2.5" title={row.modified ?? ""}>{relative(row.modified)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="text-muted-foreground flex items-center justify-between gap-2 border-t px-4 py-2">
          <span className="text-[10px] font-medium tracking-wider uppercase">{t(filtered.length === 1 ? "list.item" : "list.items", { n: filtered.length })}</span>
          {pager}
        </div>
      </div>
    );

  return (
    <div className="grid min-w-0 gap-4 lg:h-[calc(100dvh-6.5rem)] lg:grid-cols-[340px_minmax(0,1fr)]">
      <aside className="bg-card flex min-h-0 flex-col overflow-hidden rounded-xl border">
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <h1 className="text-base font-semibold">{label}</h1>
          {headerButtons}
        </div>
        <div className="border-b">{search}</div>
        {tabs}
        {sortPanel}
        <div className="text-muted-foreground flex items-center justify-between gap-2 border-b px-3 py-2">
          <span className="text-[10px] font-medium tracking-wider uppercase">{t(filtered.length === 1 ? "list.item" : "list.items", { n: filtered.length })}</span>
          {pager}
        </div>
        <div className="min-h-48 flex-1 overflow-x-hidden overflow-y-auto p-2">{filtered.length === 0 ? empty : <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">{visible.map(listRow)}</ul>}</div>
      </aside>
      <section className="bg-background flex min-h-[520px] min-w-0 flex-col overflow-hidden rounded-xl border lg:min-h-0">{detail}</section>
    </div>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <dt className={sectionLabel}>{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function Value({ field, value, api, entryPath }: { field: Field; value: unknown; api: string; entryPath: string }) {
  if (value == null || value === "" || (Array.isArray(value) && !value.length)) return <span className="text-muted-foreground">—</span>;
  if (field.type === "image" && typeof value === "string") {
    const repoPath = toRepoPath(value, entryPath);
    const src = repoPath ? `${api}/raw?path=${encodeURIComponent(repoPath)}` : value;
    return IMAGE_RE.test(value) || !repoPath ? <img src={src} alt="" className="bg-muted h-24 max-w-full rounded-lg border object-cover" /> : <code className="text-xs">{value}</code>;
  }
  if (typeof value === "boolean") return <span>{value ? t("plan.yes") : t("plan.no")}</span>;
  if (Array.isArray(value) && value.every((v) => typeof v !== "object"))
    return (
      <span className="flex flex-wrap gap-1">
        {value.map((v, i) => <span key={i} className="bg-muted rounded-md px-1.5 py-0.5 text-xs">{String(v)}</span>)}
      </span>
    );
  if (typeof value === "object") return <code className="text-muted-foreground line-clamp-3 text-xs break-all">{JSON.stringify(value)}</code>;
  return <span className="line-clamp-3 break-words">{String(value)}</span>;
}
