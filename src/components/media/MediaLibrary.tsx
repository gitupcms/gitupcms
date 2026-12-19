import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Calendar, Check, Copy, ExternalLink, File as FileIcon, FileImage, FileText, HardDrive, LayoutGrid, List, Pencil, Plus, Repeat2, Ruler,
  SlidersHorizontal, Trash2, Upload, WandSparkles, X,
} from "lucide-react";
import type { MediaItem, Usage } from "@/lib/media";
import { ImageEditor } from "./ImageEditor";
import { encodeImage } from "./encode";
import { Select } from "@/components/ui/select/react";
import { button, inputClass, sectionLabel } from "@/components/ui/island";
import { ListBody, ListCount, ListDetail, ListHeader, ListPager, ListRow, ListSearch, ListTabs, paginate } from "@/components/app/ListDetail";
import { t } from "@/lib/i18n-react";
import { cn } from "@/lib/utils";

type Library = { input: string; output: string; folders: string[]; items: MediaItem[] };
type Props = {
  api: string;
  media: string;
  library: Library;
  canEdit: boolean;
  /** `/owner/repo/branch`, for links to entries. */
  base: string;
  githubBlob: string;
  siteUrl: string | null;
};

const TYPES = { png: "PNG", jpg: "JPEG", gif: "GIF", webp: "WebP" } as const;
const SORTS = [
  { id: "date", label: "media.sort.date", icon: Calendar },
  { id: "name", label: "media.sort.name", icon: FileText },
  { id: "size", label: "media.sort.size", icon: HardDrive },
  { id: "type", label: "media.sort.type", icon: FileImage },
] as const;
const RANGES = { all: 0, today: 1, week: 7, month: 30, year: 365 } as const;
const IMAGE_RE = /\.(png|jpe?g|gif|webp|avif|svg|ico)$/i;
const CONVERTIBLE = /\.(png|jpe?g)$/i;

const extOf = (name: string) => name.split(".").pop()!.toLowerCase();
const typeOf = (name: string) => (extOf(name) === "jpeg" ? "jpg" : extOf(name));
const formatOf = (name: string) => (typeOf(name) === "jpg" ? "JPEG" : extOf(name).toUpperCase());
const lang = () => document.documentElement.lang || "en";
const num = (n: number) => n.toLocaleString(lang(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const sizeLabel = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${num(bytes / 1024)} KB` : `${num(bytes / 1024 ** 2)} MB`;
const dateLabel = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(lang(), { month: "short", day: "numeric", year: "numeric" }) : "—");
const filesLabel = (n: number) => t(n === 1 ? "media.file" : "media.files", { n });
const labelOf = (item: MediaItem) => item.title || item.name;
const draftOf = (item: MediaItem | undefined) => ({ title: item?.title ?? "", alt: item?.alt ?? "", caption: item?.caption ?? "", credit: item?.credit ?? "", folder: item?.folder ?? "" });
const sinceDays = (days: number) => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return start.getTime() - (days - 1) * 86400_000;
};

const imagesOf = (list: FileList | null | undefined) => [...(list ?? [])].filter((f) => f.type.startsWith("image/"));

export default function MediaLibrary({ api, media, library: initial, canEdit, base, githubBlob, siteUrl }: Props) {
  const [library, setLibrary] = useState(initial);
  const [selected, setSelected] = useState(() => new URL(location.href).searchParams.get("file"));
  const current = library.items.find((i) => i.path === selected);
  const [draft, setDraft] = useState(() => draftOf(current));
  const [measured, setMeasured] = useState<{ path: string; width: number; height: number } | null>(null);

  const [view, setView] = useState<"list" | "grid">("list");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [folder, setFolder] = useState("all");
  const [usedBy, setUsedBy] = useState("all");
  const [sort, setSort] = useState<(typeof SORTS)[number]["id"]>("date");
  const [range, setRange] = useState<keyof typeof RANGES>("all");
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [newFolder, setNewFolder] = useState<string | null>(null);

  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [dropping, setDropping] = useState(false);
  const [editing, setEditing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);

  const select = (path: string | null, items = library.items) => {
    setSelected(path);
    setDraft(draftOf(items.find((i) => i.path === path)));
    const url = new URL(location.href);
    if (path) url.searchParams.set("file", path);
    else url.searchParams.delete("file");
    history.replaceState(history.state, "", url);
  };

  const notify = (text: string, error = false) => {
    setNotice({ text, error });
    setTimeout(() => setNotice((n) => (n?.text === text ? null : n)), error ? 6000 : 3000);
  };

  const request = async (method: string, body: FormData | object) => {
    const res = await fetch(`${api}/media`, {
      method,
      ...(body instanceof FormData ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ media, ...body }) }),
    });
    const json = await res.json().catch(() => ({ error: t("members.unexpected") }));
    if (!res.ok) throw new Error(json.error ?? t("media.requestFailed"));
    return json.data;
  };

  /** Runs a write, then reloads the library and selects `next` (or keeps the selection). */
  const run = async (label: string, action: () => Promise<string | null | void>, done?: string) => {
    setBusy(label);
    try {
      const next = await action();
      const res = await fetch(`${api}/media?media=${encodeURIComponent(media)}`);
      const fresh: Library = (await res.json()).data ?? library;
      setLibrary(fresh);
      select(next === undefined ? selected : next, fresh.items);
      if (done) notify(done);
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setBusy(null);
    }
  };

  const upload = (files: File[]) => {
    if (!canEdit || !files.length || busy) return;
    const target = folder === "all" ? "" : folder;
    void run(t("media.uploading"), async () => {
      let last = "";
      for (const [i, file] of files.entries()) {
        setBusy(t("media.uploadingOf", { i: i + 1, n: files.length }));
        const form = new FormData();
        form.set("media", media);
        form.set("file", file);
        form.set("folder", target);
        last = (await request("POST", form)).path;
      }
      return last;
    }, files.length === 1 ? t("media.uploaded") : t("media.uploadedMany", { n: files.length }));
  };
  // Handlers read the latest state through this ref, so listeners attach once.
  const uploadRef = useRef(upload);
  uploadRef.current = upload;

  // Drop or paste images anywhere on the page.
  useEffect(() => {
    if (!canEdit) return;
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.items ?? [])].some((i) => i.kind === "file");
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDropping(true);
    };
    const leave = (e: DragEvent) => !e.relatedTarget && setDropping(false);
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDropping(false);
      uploadRef.current(imagesOf(e.dataTransfer?.files));
    };
    const paste = (e: ClipboardEvent) => {
      const files = imagesOf(e.clipboardData?.files);
      if (!files.length) return;
      e.preventDefault();
      // Pasted screenshots are all called image.png; give them a dated name.
      uploadRef.current(files.map((f) => (f.name === "image.png" ? new File([f], `pasted-${Date.now()}.png`, { type: f.type }) : f)));
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    document.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
      document.removeEventListener("paste", paste);
    };
  }, [canEdit]);

  const pages = useMemo(() => {
    const seen = new Map<string, Usage>();
    for (const item of library.items) for (const u of item.usedIn) seen.set(u.path, u);
    return [...seen.values()].sort((a, b) => a.title.localeCompare(b.title));
  }, [library]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const since = RANGES[range] ? sinceDays(RANGES[range]) : 0;
    const list = library.items.filter(
      (i) =>
        (folder === "all" || i.folder === folder) &&
        (!q || [i.name, i.title, i.alt].some((s) => s.toLowerCase().includes(q))) &&
        (!type || (type === "image" ? IMAGE_RE.test(i.name) : typeOf(i.name) === type)) &&
        (!since || (i.modified && Date.parse(i.modified) >= since)) &&
        (!unusedOnly || !i.usedIn.length) &&
        (usedBy === "all" || i.usedIn.some((u) => u.path === usedBy)),
    );
    const by = {
      date: (a: MediaItem, b: MediaItem) => (b.modified ?? "").localeCompare(a.modified ?? ""),
      name: (a: MediaItem, b: MediaItem) => a.name.localeCompare(b.name),
      size: (a: MediaItem, b: MediaItem) => b.size - a.size,
      type: (a: MediaItem, b: MediaItem) => typeOf(a.name).localeCompare(typeOf(b.name)) || a.name.localeCompare(b.name),
    }[sort];
    return list.sort(by);
  }, [library, query, type, folder, usedBy, sort, range, unusedOnly]);

  const { pageCount, current: currentPage, visible } = paginate(filtered, page, pageSize);
  const filter = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };
  const unused = library.items.filter((i) => !i.usedIn.length);
  const folderOptions = [{ value: "", label: t("media.mainLibrary") }, ...library.folders.map((f) => ({ value: f, label: f }))];

  const raw = (item: MediaItem) => `${api}/raw?path=${encodeURIComponent(item.path)}&v=${item.sha.slice(0, 8)}`;
  const fileUrl = (item: MediaItem) => (item.path.startsWith("public/") ? `${siteUrl ?? ""}${item.path.slice("public".length)}` : `${githubBlob}${item.path}`);
  const size = current && measured?.path === current.path ? measured : null;
  const dirty = current ? (Object.keys(draft) as (keyof typeof draft)[]).some((k) => draft[k] !== draftOf(current)[k]) : false;

  const saveDetails = () =>
    current &&
    run(t("media.saving"), async () => (await request("PATCH", { path: current.path, ...draft, folder: draft.folder === current.folder ? undefined : draft.folder })).path, t("media.saved"));

  const replace = (file: File, label: string, done: string) =>
    current &&
    run(label, async () => {
      const form = new FormData();
      form.set("media", media);
      form.set("path", current.path);
      form.set("file", file);
      return (await request("POST", form)).path;
    }, done);

  const convert = async () => {
    if (!current) return;
    const blob = await encodeImage(raw(current), "image/webp").catch((e) => notify(e.message, true));
    if (blob) void replace(new File([blob], current.name.replace(/\.[^.]+$/, ".webp"), { type: "image/webp" }), t("media.converting"), t("media.converted"));
  };

  const remove = (paths: string[], question: string) => {
    if (!confirm(question)) return;
    void run(t("media.deleting"), async () => {
      await request("DELETE", { paths });
      return paths.includes(selected ?? "") ? null : selected;
    }, paths.length === 1 ? t("media.deleted") : t("media.deletedMany", { n: paths.length }));
  };

  const createFolder = () => {
    const name = newFolder?.trim();
    if (!name) return setNewFolder(null);
    void run(t("media.creatingFolder"), async () => {
      const { folder: created } = await request("PUT", { folder: name });
      setNewFolder(null);
      setFolder(created);
      return selected;
    }, t("media.folderCreated"));
  };

  const row = (item: MediaItem) => (
    <ListRow
      key={item.path}
      selected={item.path === selected}
      onClick={() => select(item.path)}
      media={<Thumb item={item} src={raw(item)} className="size-10 rounded-md" />}
      title={labelOf(item)}
      subtitle={`${sizeLabel(item.size)} · ${dateLabel(item.modified)}`}
    />
  );

  return (
    <ListDetail
      className={dropping ? "outline-primary rounded-xl outline-2 outline-offset-4 outline-dashed" : ""}
      list={
        <>
        <ListHeader
          title={t("media.title")}
          subtitle={<>{filtered.length === library.items.length ? filesLabel(library.items.length) : t("media.filesOf", { shown: filtered.length, total: library.items.length })}{canEdit && ` · ${t("media.dropHint")}`}</>}
          actions={
            <>
            <button
              type="button"
              className={button("ghost", "icon")}
              aria-label={t(view === "list" ? "media.gridView" : "media.listView")}
              title={t(view === "list" ? "media.gridView" : "media.listView")}
              onClick={() => setView(view === "list" ? "grid" : "list")}
            >
              {view === "list" ? <List /> : <LayoutGrid />}
            </button>
            {canEdit && (
              <button type="button" className={`${button("outline", "icon")} rounded-full shadow-xs`} aria-label={t("media.upload")} title={t("media.upload")} onClick={() => fileInput.current?.click()}>
                <Upload />
              </button>
            )}
            </>
          }
        />

        <ListSearch label={t("media.search")} value={query} onChange={filter(setQuery)} />

        <ListTabs
          tabs={[{ id: "", label: t("media.all") }, { id: "image", label: t("media.images") }, ...Object.entries(TYPES).map(([id, label]) => ({ id, label }))]}
          value={type}
          onChange={filter(setType)}
          extra={
            <button
              type="button"
              className={`${button(filtersOpen ? "outline" : "ghost", "icon")} ms-auto size-7`}
              aria-label={t(filtersOpen ? "media.hideFilters" : "media.showFilters")}
              aria-pressed={filtersOpen}
              title={t(filtersOpen ? "media.hideFilters" : "media.showFilters")}
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <SlidersHorizontal />
            </button>
          }
        >
          {filtersOpen && (
            <div className="grid gap-3">
              {newFolder === null ? (
                <div className="flex items-center gap-1">
                  <Select aria-label={t("media.folder")} size="sm" className="min-w-0 flex-1" value={folder} onChange={filter(setFolder)} options={[{ value: "all", label: t("media.allFolders") }, ...folderOptions]} />
                  {canEdit && (
                    <button type="button" className={`${button("outline", "icon")} size-8`} aria-label={t("media.newFolder")} title={t("media.newFolder")} onClick={() => setNewFolder("")}>
                      <Plus />
                    </button>
                  )}
                </div>
              ) : (
                <form className="flex items-center gap-1" onSubmit={(e) => (e.preventDefault(), createFolder())}>
                  <input aria-label={t("media.folderName")} placeholder={t("media.folderName")} autoFocus className={`${inputClass} h-8 min-w-0 text-xs md:text-xs`} value={newFolder} onChange={(e) => setNewFolder(e.target.value)} />
                  <button type="submit" className={`${button("primary", "icon")} size-8`} aria-label={t("media.createFolder")} disabled={!newFolder.trim() || !!busy}><Check /></button>
                  <button type="button" className={`${button("ghost", "icon")} size-8`} aria-label={t("common.cancel")} onClick={() => setNewFolder(null)}><X /></button>
                </form>
              )}

              <label className="grid grid-cols-[minmax(0,1fr)] gap-1">
                <span className={sectionLabel}>{t("media.page")}</span>
                <Select size="sm" className="w-full" value={usedBy} onChange={filter(setUsedBy)} options={[{ value: "all", label: t("media.allPages") }, ...pages.map((p) => ({ value: p.path, label: p.title }))]} />
              </label>

              <div className="grid gap-1">
                <p className={sectionLabel}>{t("media.sortBy")}</p>
                <div className="grid grid-cols-2 gap-1">
                  {SORTS.map(({ id, label, icon: Icon }) => (
                    <Chip key={id} active={sort === id} onClick={() => setSort(id)}><Icon /> {t(label)}</Chip>
                  ))}
                </div>
              </div>

              <div className="grid gap-1">
                <p className={sectionLabel}>{t("media.dateRange")}</p>
                <div className="grid grid-cols-3 gap-1">
                  {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((r) => (
                    <Chip key={r} active={range === r} onClick={() => filter(setRange)(r)} className="justify-center">{t(`media.range.${r}`)}</Chip>
                  ))}
                </div>
              </div>

              <div className="grid gap-1">
                <p className={sectionLabel}>{t("media.options")}</p>
                <Chip active={unusedOnly} onClick={() => filter(setUnusedOnly)(!unusedOnly)}><FileImage /> {t("media.unusedOnly")}</Chip>
              </div>
            </div>
          )}
        </ListTabs>

        <ListCount count={filtered.length} />

        <ListBody empty={filtered.length === 0 && t(library.items.length ? "media.noMatch" : "media.empty")}>
          {view === "list" ? (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">{visible.map(row)}</ul>
          ) : (
            <ul className="grid grid-cols-2 gap-2">
              {visible.map((item) => (
                <li key={item.path}>
                  <button
                    type="button"
                    onClick={() => select(item.path)}
                    aria-current={item.path === selected || undefined}
                    className={`block w-full overflow-hidden rounded-lg border text-left ${item.path === selected ? "border-primary" : "hover:border-foreground/40"}`}
                  >
                    <Thumb item={item} src={raw(item)} className="aspect-square w-full" />
                    <span className="block truncate px-2 py-1.5 text-xs">{labelOf(item)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </ListBody>

        <ListPager
          total={filtered.length}
          page={currentPage}
          pageCount={pageCount}
          pageSize={pageSize}
          onPage={setPage}
          onPageSize={filter(setPageSize)}
          aside={
            <>
            {canEdit && (
              <button
                type="button"
                className="hover:text-foreground hover:underline disabled:opacity-50"
                disabled={!unused.length || !!busy}
                title={unused.length ? t(unused.length === 1 ? "media.unusedOne" : "media.unusedMany", { n: unused.length }) : t("media.allUsed")}
                onClick={() =>
                  remove(
                    unused.map((i) => i.path),
                    t(unused.length === 1 ? "media.cleanupOne" : "media.cleanupMany", { n: unused.length }),
                  )
                }
              >
                {t("media.cleanup")}
              </button>
            )}
            </>
          }
        />
        </>
      }
    >

      <div className="bg-background grid min-h-[520px] min-w-0 overflow-hidden rounded-xl border lg:min-h-0 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="flex min-h-0 min-w-0 flex-col border-b xl:border-e xl:border-b-0">
          {current ? (
            <>
              <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
                <p className="min-w-0 truncate text-sm font-medium" title={current.path}>{current.path}</p>
                <button type="button" className={button("ghost", "icon")} aria-label={t("media.closePreview")} title={t("media.closePreview")} onClick={() => select(null)}>
                  <X />
                </button>
              </div>
              <div className="bg-muted/30 grid min-h-0 min-w-0 flex-1 place-items-center overflow-hidden p-6">
                {IMAGE_RE.test(current.name) ? (
                  <img
                    key={current.sha}
                    src={raw(current)}
                    alt={current.alt}
                    className="max-h-full max-w-full object-contain"
                    onLoad={(e) => setMeasured({ path: current.path, width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
                  />
                ) : (
                  <FileIcon className="text-muted-foreground size-16" />
                )}
              </div>
              <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs">
                <span>
                  {size ? `${size.width} × ${size.height}` : "—"} · {sizeLabel(current.size)} · {formatOf(current.name)}
                </span>
                <span>{t("media.uploadedOn", { date: dateLabel(current.modified) })}</span>
              </div>
            </>
          ) : (
            <div className="grid flex-1 place-items-center p-6">
              <div className={`mx-auto grid w-full max-w-md justify-items-center gap-3 rounded-2xl border-2 border-dashed px-8 py-12 text-center transition ${dropping ? "border-primary bg-primary/5" : "bg-muted/30"}`}>
                <span className="bg-background grid size-16 place-items-center rounded-full border shadow-xs">
                  <Upload className="size-6" />
                </span>
                {canEdit ? (
                  <>
                    <div className="grid gap-1">
                      <p className="font-medium">{t("media.dropHere")}</p>
                      <p className="text-muted-foreground text-sm">{t("media.orChoose")}</p>
                    </div>
                    <button type="button" className={button("outline")} disabled={!!busy} onClick={() => fileInput.current?.click()}>
                      <Upload /> {t("media.browse")}
                    </button>
                  </>
                ) : (
                  <p className="text-muted-foreground text-sm">{t("media.pickFile")}</p>
                )}
              </div>
            </div>
          )}
        </section>

        <aside className="flex min-h-0 min-w-0 flex-col overflow-y-auto overflow-x-hidden">
          {current ? (
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 p-4">
              <form className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2" onSubmit={(e) => (e.preventDefault(), void saveDetails())}>
                <Field label={t("media.field.title")}>
                  <input className={`${inputClass} h-9`} disabled={!canEdit} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                </Field>
                <Field label={t("media.field.alt")}>
                  <textarea rows={2} className={cn(inputClass, "resize-none py-1.5")} disabled={!canEdit} placeholder={t("media.altPlaceholder")} value={draft.alt} onChange={(e) => setDraft({ ...draft, alt: e.target.value })} />
                </Field>
                <Field label={t("media.field.caption")}>
                  <textarea rows={2} className={cn(inputClass, "resize-none py-1.5")} disabled={!canEdit} placeholder={t("media.captionPlaceholder")} value={draft.caption} onChange={(e) => setDraft({ ...draft, caption: e.target.value })} />
                </Field>
                <Field label={t("media.field.credit")}>
                  <input className={`${inputClass} h-9`} disabled={!canEdit} placeholder={t("media.creditPlaceholder")} value={draft.credit} onChange={(e) => setDraft({ ...draft, credit: e.target.value })} />
                </Field>
                <Field label={t("media.field.location")}>
                  <Select className="w-full" disabled={!canEdit} value={draft.folder} onChange={(folder) => setDraft({ ...draft, folder })} options={folderOptions} />
                </Field>
                {canEdit && (
                  <button type="submit" className={`${button("primary")} w-full min-w-0`} disabled={!dirty || !!busy}>
                    {busy === t("media.saving") ? busy : t("seo.save")}
                  </button>
                )}
                <p className="text-muted-foreground line-clamp-2 text-xs">{t("media.detailsHelp")}</p>
              </form>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
                <p className={sectionLabel}>{t("media.fileUrl")}</p>
                <div className="flex items-center gap-1 rounded-lg border py-1 ps-2 pe-1">
                  <input readOnly aria-label={t("media.fileUrl")} title={fileUrl(current)} value={fileUrl(current)} className="w-full min-w-0 flex-1 truncate bg-transparent py-1 font-mono text-xs outline-none" />
                  <button
                    type="button"
                    className={`${button("ghost", "icon")} size-7`}
                    aria-label={t("media.copyUrl")}
                    title={t("media.copyUrl")}
                    onClick={() => void navigator.clipboard.writeText(fileUrl(current)).then(() => notify(t("media.urlCopied")))}
                  >
                    <Copy />
                  </button>
                </div>
              </div>

              {canEdit && (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
                  <p className={sectionLabel}>{t("media.actions")}</p>
                  <button
                    type="button"
                    className={cn(button("outline"), "h-8 justify-start")}
                    disabled={!CONVERTIBLE.test(current.name) || !!busy}
                    title={t(CONVERTIBLE.test(current.name) ? "media.convertHelp" : "media.convertOnly")}
                    onClick={() => void convert()}
                  >
                    <WandSparkles /> {busy === t("media.converting") ? busy : t("media.convert")}
                  </button>
                  <button type="button" className={cn(button("outline"), "h-8 justify-start")} disabled={!!busy} onClick={() => replaceInput.current?.click()}>
                    <Repeat2 /> {busy === t("media.replacing") ? busy : t("media.replace")}
                  </button>
                  <input
                    ref={replaceInput}
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    tabIndex={-1}
                    aria-label={t("media.replacement")}
                    onChange={(e) => {
                      const file = e.currentTarget.files?.[0];
                      e.currentTarget.value = "";
                      if (file) void replace(file, t("media.replacing"), t("media.replaced"));
                    }}
                  />
                  <button type="button" className={cn(button("outline"), "h-8 justify-start")} disabled={!IMAGE_RE.test(current.name) || /\.svg$/i.test(current.name) || !!busy} onClick={() => setEditing(true)}>
                    <Pencil /> {t("media.editImage")}
                  </button>
                  <button
                    type="button"
                    className={cn(button("destructive"), "h-8 justify-start")}
                    disabled={!!busy}
                    onClick={() =>
                      remove(
                        [current.path],
                        current.usedIn.length
                          ? t(current.usedIn.length === 1 ? "media.deleteUsedOne" : "media.deleteUsedMany", { name: current.name, n: current.usedIn.length })
                          : t("media.deleteConfirm", { name: current.name }),
                      )
                    }
                  >
                    <Trash2 /> {t("media.delete")}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
                <p className={sectionLabel}>{t("media.details")}</p>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs">
                  <dt className="text-muted-foreground">{t("media.filename")}</dt>
                  <dd className="truncate text-end" title={current.name}>{current.name}</dd>
                  <dt className="text-muted-foreground">{t("media.modified")}</dt>
                  <dd className="truncate text-end" title={dateLabel(current.modified)}>{dateLabel(current.modified)}</dd>
                  <dt className="text-muted-foreground">{t("media.fileSize")}</dt>
                  <dd className="truncate text-end" title={sizeLabel(current.size)}>{sizeLabel(current.size)}</dd>
                  <dt className="text-muted-foreground flex items-center gap-1"><Ruler className="size-3" /> {t("media.dimensions")}</dt>
                  <dd className="truncate text-end">{size ? `${size.width} × ${size.height}` : "—"}</dd>
                  <dt className="text-muted-foreground flex items-center gap-1"><HardDrive className="size-3" /> {t("media.format")}</dt>
                  <dd className="truncate text-end" title={formatOf(current.name)}>{formatOf(current.name)}</dd>
                </dl>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
                <p className={sectionLabel}>{t("media.usedIn")}</p>
                {current.usedIn.length === 0 ? (
                  <p className="text-muted-foreground rounded-lg border border-dashed p-2 text-xs">{t("media.notReferenced")}</p>
                ) : (
                  <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
                    {current.usedIn.map((u) => (
                      <li key={u.path} className="min-w-0 w-full">
                        <a
                          href={u.collection ? `${base}/collection/${u.collection}/edit/${u.slug}` : `${githubBlob}${u.path}`}
                          target={u.collection ? undefined : "_blank"}
                          rel="noreferrer"
                          className="hover:bg-muted/60 flex min-w-0 w-full items-center gap-2 rounded-lg border p-2 text-xs"
                        >
                          <span className="bg-muted text-muted-foreground grid size-7 shrink-0 place-items-center rounded-md">
                            {u.collection ? <FileImage className="size-3.5" /> : <FileText className="size-3.5" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium" title={u.title}>{u.title}</span>
                            <span className="text-muted-foreground block truncate" title={u.collection ?? t("media.sourceFile")}>{u.collection ?? t("media.sourceFile")}</span>
                          </span>
                          <ExternalLink className="size-3.5 shrink-0" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground p-5 text-sm">{t("media.selectFile")}</p>
          )}
        </aside>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label={t("media.uploadImages")}
        onChange={(e) => {
          const files = imagesOf(e.currentTarget.files);
          e.currentTarget.value = "";
          upload(files);
        }}
      />

      {editing && current && (
        <ImageEditor
          src={raw(current)}
          name={current.name}
          onClose={() => setEditing(false)}
          onSave={(file) => {
            setEditing(false);
            void replace(file, t("media.savingImage"), t("media.imageSaved"));
          }}
        />
      )}

      {(busy || notice) && (
        <div
          role="status"
          className={`bg-card fixed right-5 bottom-5 z-50 max-w-sm rounded-xl border px-4 py-3 text-sm shadow-lg ${notice?.error && !busy ? "text-destructive" : ""}`}
        >
          {busy ?? notice?.text}
        </div>
      )}
    </ListDetail>
  );
}

function Chip({ active, onClick, className = "", children }: { active: boolean; onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex h-7 items-center gap-1.5 rounded-md border px-2 text-[11px] [&_svg]:size-3 ${active ? "bg-muted text-foreground ring-primary/40 ring-1" : "text-muted-foreground hover:bg-muted/60"} ${className}`}
    >
      {children}
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}

function Thumb({ item, src, className }: { item: MediaItem; src: string; className: string }) {
  return IMAGE_RE.test(item.name) ? (
    <img src={src} alt="" loading="lazy" className={`bg-muted shrink-0 object-cover ${className}`} />
  ) : (
    <span className={`bg-muted grid shrink-0 place-items-center ${className}`}>
      <FileIcon className="text-muted-foreground size-4" />
    </span>
  );
}
