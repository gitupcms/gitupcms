import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useStore } from "@nanostores/react";
import { ArrowUpRight, Braces, Calendar, ChevronDown, CircleChevronDown, Hash, Image, Link2, List, PanelRightClose, Text, ToggleLeft, ExternalLink, GripVertical, History, ImagePlus, MoreVertical, Plus, Trash2 } from "lucide-react";
import { SeoPanel, scoreTone, useSeo } from "./SeoPanel";
import type { Collection, Field } from "@/lib/detect";
import "@fontsource-variable/source-serif-4";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible/react";
import MarkdownField from "./MarkdownField";
import type { StagedImage } from "@/lib/staged";
import { Select } from "@/components/ui/select/react";
import { $status, $values } from "./store";
import { slugify, toFieldValue, toRepoPath, type LinkSettings } from "./paths";
import { t } from "@/lib/i18n-react";

// Same token classes as the Bejamas Input/Textarea/NativeSelect, so the island matches the shell.
const inputClass =
  "dark:bg-input/30 border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full min-w-0 rounded-lg border bg-muted/50 px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:ring-3 md:text-sm";
const textareaClass =
  "dark:bg-input/30 border-input focus-visible:border-ring focus-visible:ring-ring/50 min-h-24 w-full rounded-lg border bg-muted/50 px-3 py-2 text-base shadow-xs outline-none focus-visible:ring-3 md:text-sm";
const buttonClass = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-muted disabled:opacity-50";
const squareButtonClass = "hover:bg-muted inline-flex size-9 shrink-0 items-center justify-center rounded-lg border";
const iconButtonClass = "hover:bg-muted inline-flex size-6 items-center justify-center rounded";
const primaryButtonClass =
  "btn-emphasis inline-flex h-9 items-center justify-center rounded-lg px-4 text-sm font-medium disabled:opacity-50";

type Props = {
  api: string;
  listUrl: string;
  editUrl: string;
  collection: Collection;
  entry: { slug: string; sha: string; data: Record<string, any> } | null;
  references: Record<string, string[]>;
  media: (LinkSettings & { files: string[] }) | null;
  /** Media libraries for the image picker (Configure site → Media), the default first. */
  libraries?: PickerLibrary[];
  githubUrl?: string;
  historyUrl?: string;
  /** https://host of the site, for the search preview and internal links. */
  siteUrl?: string | null;
  /** "Fix with AI" is available. */
  ai?: boolean;
  /** Theme file that emits JSON-LD, null when none was found. */
  structuredData?: string | null;
  /** The site uses Tailwind 4: colors and buttons in the body are written as its classes. */
  tailwind?: boolean;
  /** Viewers: no Save or Delete. */
  readOnly?: boolean;
  /** Language folders a new entry can go into (a localized collection); empty otherwise. */
  locales?: string[];
  /** The site's default language: the select starts on it. */
  defaultLocale?: string;
  /** The content task a new entry is written for. */
  task?: { n: number; title: string } | null;
};

const IMAGE_RE = /\.(png|jpe?g|gif|webp|avif|svg)$/i;

const labelOf = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());

const emptyValue = (field: Field): any => {
  if (field.default !== undefined) return field.default;
  switch (field.type) {
    case "boolean":
      return false;
    case "list":
      return [];
    case "object":
      return Object.fromEntries((field.fields ?? []).map((f) => [f.name, emptyValue(f)]));
    case "number":
      return null;
    default:
      return "";
  }
};

/** `2020-03-16T05:35:07Z` -> `2020-03-16T08:35:07` in the browser's time zone, or null if it is not a timestamp. */
export const localDateTime = (value: string) => {
  const date = new Date(value);
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value) || Number.isNaN(date.getTime())) return null;
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
};

const isEmpty = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

/** Drops empty optional values so files don't fill up with `key: ""`. */
const clean = (fields: Field[], data: Record<string, any>) => {
  const out = { ...data };
  for (const field of fields) {
    if (field.type === "object" && out[field.name] && typeof out[field.name] === "object")
      out[field.name] = clean(field.fields ?? [], out[field.name]);
    if (!field.required && field.type !== "markdown" && field.type !== "boolean" && isEmpty(out[field.name])) delete out[field.name];
  }
  return out;
};

const missingRequired = (fields: Field[], data: Record<string, any>) =>
  fields.filter((f) => f.required && f.type !== "boolean" && isEmpty(data[f.name])).map((f) => f.name);

export default function EntryForm({ api, listUrl, editUrl, collection, entry, references, media, libraries, githubUrl, historyUrl, siteUrl = null, ai, structuredData, tailwind, readOnly, locales = [], defaultLocale, task }: Props) {
  const values = useStore($values);
  const status = useStore($status);
  const [slug, setSlug] = useState(entry?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(entry));
  const [lang, setLang] = useState(defaultLocale && locales.includes(defaultLocale) ? defaultLocale : (locales[0] ?? ""));
  // New entries of a localized collection are written into the picked language folder.
  const fullSlug = lang && slug ? `${lang}/${slug}` : slug;
  const [sha, setSha] = useState(entry?.sha ?? "");
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState("");
  const [seoOpen, setSeoOpen] = useRemembered("entrySeoOpen", false);
  const [propsOpen, setPropsOpen] = useRemembered("entryPropsOpen", true);
  const [picker, setPicker] = useState<((path: string) => void) | null>(null);
  const actions = typeof document !== "undefined" ? document.getElementById("entry-actions") : null;
  const redirecting = useRef(false);
  /** Images added in the body editor since the last save: committed with the entry. */
  const images = useRef<StagedImage[]>([]);
  const dirty = ready && JSON.stringify(values) !== saved;

  useEffect(() => {
    const initial = entry ? { ...entry.data } : Object.fromEntries(collection.fields.map((f) => [f.name, emptyValue(f)]));
    if (task && collection.primary) initial[collection.primary] = task.title;
    $values.set(initial);
    setSaved(JSON.stringify(initial));
    $status.set({ state: "idle" });
    setReady(true);
  }, []);

  // Unsaved edits only live in this tab, so warn before leaving.
  useEffect(() => {
    if (!dirty || readOnly) return;
    const warn = (e: BeforeUnloadEvent) => !redirecting.current && e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  // New entries get their filename from the title until the user edits it.
  useEffect(() => {
    if (slugTouched || !collection.primary) return;
    const base = slugify(String(values[collection.primary] ?? ""));
    setSlug(base ? `${base}.${collection.extension}` : "");
  }, [values[collection.primary], slugTouched]);

  const entryPath = `${collection.path}/${fullSlug || `new.${collection.extension}`}`;
  const seo = useSeo(collection, values, fullSlug, siteUrl, structuredData);

  const save = async () => {
    const missing = missingRequired(collection.fields, values);
    // A required property may be in the closed section.
    if (missing.length || !slug) setPropsOpen(true);
    if (missing.length) return $status.set({ state: "error", message: t("editor.required", { fields: missing.join(", ") }) });
    if (!slug) return $status.set({ state: "error", message: t("editor.filenameRequired") });
    $status.set({ state: "saving" });
    const data = clean(collection.fields, values);
    // An image added and removed again isn't committed.
    const text = JSON.stringify(data);
    const used = images.current.filter((i) => text.includes(i.path.split("/").pop()!));
    const res = await fetch(`${api}/entries`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ collection: collection.name, slug: fullSlug, sha: sha || undefined, data, images: used, task: task?.n }),
    });
    const json = await res.json().catch(() => ({ error: t("members.unexpected") }));
    if (!res.ok) return $status.set({ state: "error", message: json.error });
    images.current.splice(0);
    setSaved(JSON.stringify(values));
    if (!entry) {
      // The saved state is not applied before the page changes, so the leave warning is skipped by hand.
      redirecting.current = true;
      return (location.href = `${editUrl}/${json.data.slug}`);
    }
    setSha(json.data.sha);
    // First change sent to review: reload to show the review bar.
    if (json.data.review && !document.getElementById("review-bar")) return location.reload();
    $status.set({ state: "saved", message: t(json.data.review ? "editor.savedReview" : "editor.savedCommitted") });
  };

  const remove = async () => {
    if (!entry || !confirm(t("editor.confirmDelete", { name: entry.slug }))) return;
    $status.set({ state: "saving" });
    const res = await fetch(`${api}/entries`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ collection: collection.name, slug: entry.slug, sha }),
    });
    const json = await res.json().catch(() => ({ error: t("members.unexpected") }));
    if (!res.ok) return $status.set({ state: "error", message: json.error });
    setSaved(JSON.stringify(values));
    location.href = listUrl;
  };

  if (!ready) return null;

  /** "+" next to a list's label appends an empty item. */
  const adder = (field: Field, value: any, onChange: (v: any) => void) =>
    field.type === "list" && !readOnly
      ? () => onChange([...(Array.isArray(value) ? value : []), emptyValue({ ...(field.of ?? { name: field.name, type: "string" }), default: undefined })])
      : undefined;

  const renderField = (field: Field, value: any, onChange: (v: any) => void, id: string, bare = false, main = false): ReactNode => {
    switch (field.type) {
      case "markdown":
        return <MarkdownField id={id} label={labelOf(field.name)} value={value ?? ""} onChange={onChange} api={api} entryPath={entryPath} images={images.current} tailwind={tailwind} main={main} />;
      case "text":
        return <textarea id={id} className={`${textareaClass} ${collection.data ? "" : "min-h-16! field-sizing-content"}`} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
      case "number":
        return (
          <input id={id} type="number" className={inputClass} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
        );
      case "boolean":
        return <input id={id} type="checkbox" className="size-4 accent-current" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />;
      case "date": {
        const str = value == null ? "" : String(value);
        if (/^\d{4}-\d{2}-\d{2}$|^$/.test(str))
          return <input id={id} type="date" className={inputClass} value={str} onChange={(e) => onChange(e.target.value)} />;
        const local = localDateTime(str);
        // Timestamps show in local time and are written back as ISO only when edited.
        return local ? (
          <input id={id} type="datetime-local" step={1} className={inputClass} value={local} onChange={(e) => e.target.value && onChange(new Date(e.target.value).toISOString())} />
        ) : (
          <input id={id} className={inputClass} value={str} onChange={(e) => onChange(e.target.value)} />
        );
      }
      case "select":
        return (
          <Select id={id} className="w-full" value={value ?? ""} onChange={onChange} options={[{ value: "", label: "—" }, ...(field.options ?? []).map((o) => ({ value: o, label: o }))]} />
        );
      case "reference": {
        const options = references[field.collection ?? ""] ?? [];
        return (
          <Select
            id={id}
            className="w-full"
            value={value ?? ""}
            onChange={onChange}
            options={[{ value: "", label: "—" }, ...(value && !options.includes(value) ? [value] : []), ...options].map((o) => (typeof o === "string" ? { value: o, label: o } : o))}
          />
        );
      }
      case "image": {
        const repoPath = typeof value === "string" && value ? toRepoPath(value, entryPath) : null;
        const preview = repoPath ? `${api}/raw?path=${encodeURIComponent(repoPath)}` : typeof value === "string" ? value : "";
        const pick = () => setPicker(() => (path: string) => onChange(path));
        return preview ? (
          <div className="group relative size-24 overflow-hidden rounded-lg border">
            <img src={preview} alt={String(value)} title={String(value)} className="size-full object-cover text-xs" />
            <div className="bg-background/90 absolute right-1.5 bottom-1.5 flex rounded-md border shadow-xs">
              <a href={preview} target="_blank" rel="noreferrer" className={iconButtonClass} aria-label={t("editor.openImage")} title={t("editor.openImage")}>
                <ArrowUpRight className="size-3.5" />
              </a>
              <button type="button" className={iconButtonClass} onClick={pick} aria-label={t("editor.changeImage")} title={t("editor.changeImage")}>
                <ImagePlus className="size-3.5" />
              </button>
              <button type="button" className={iconButtonClass} onClick={() => onChange("")} aria-label={t("editor.removeImage")} title={t("editor.removeImage")}>
                <Trash2 className="size-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <button type="button" id={id} onClick={pick} className="hover:bg-muted text-muted-foreground flex size-24 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-xs">
            <ImagePlus className="size-5" />
            {t("editor.addImage")}
          </button>
        );
      }
      case "object":
        return (
          <fieldset className={bare ? "flex flex-col gap-4" : "flex flex-col gap-4 rounded-lg border p-4"}>
            {(field.fields ?? []).map((sub) => (
              <FieldRow key={sub.name} field={sub} id={`${id}.${sub.name}`} onAdd={adder(sub, value?.[sub.name], (v) => onChange({ ...(value ?? {}), [sub.name]: v }))}>
                {renderField(sub, value?.[sub.name], (v) => onChange({ ...(value ?? {}), [sub.name]: v }), `${id}.${sub.name}`)}
              </FieldRow>
            ))}
          </fieldset>
        );
      case "list": {
        const items: any[] = Array.isArray(value) ? value : [];
        const of = field.of ?? { name: field.name, type: "string" };
        const summary = (item: any) => (of.fields ?? []).map((f) => item?.[f.name]).find((v) => typeof v === "string" && v.trim()) ?? "";
        return (
          <ListField
            items={items}
            onChange={onChange}
            label={labelOf(field.name)}
            summary={of.type === "object" ? summary : undefined}
            renderItem={(item, i) => renderField(of, item, (v) => onChange(items.map((x, j) => (j === i ? v : x))), `${id}.${i}`, true)}
          />
        );
      }
      default:
        return <input id={id} className={inputClass} value={value == null ? "" : String(value)} onChange={(e) => onChange(e.target.value)} />;
    }
  };

  const header = (
    <>
      {status.message && (
        <span role="status" className={`hidden max-w-xs truncate text-sm sm:inline ${status.state === "error" ? "text-destructive" : "text-muted-foreground"}`} title={status.message}>
          {status.message}
        </span>
      )}
      {!collection.data && (
        <button type="button" className={`${buttonClass} h-9`} onClick={() => setSeoOpen(!seoOpen)} aria-expanded={seoOpen} aria-controls="entry-seo">
          SEO <span className={`max-sm:hidden rounded-full px-1.5 text-xs tabular-nums ${scoreTone(seo.result.score)}`}>{seo.result.score}</span>
        </button>
      )}
      {historyUrl && (
        <a href={historyUrl} target="_blank" rel="noreferrer" className={squareButtonClass} aria-label={t("editor.history")} title={t("editor.history")}>
          <History className="size-4" />
        </a>
      )}
      {readOnly ? (
        <span className="text-muted-foreground text-sm">{t("editor.viewOnly")}</span>
      ) : (
        <button type="button" className={primaryButtonClass} onClick={save} disabled={status.state === "saving"}>
          {status.state === "saving" ? t("media.saving") : entry ? t("seo.save") : t("menus.create")}
        </button>
      )}
      {entry && (
        <details className="relative">
          <summary className={`${squareButtonClass} cursor-pointer list-none`} aria-label={t("editor.moreActions")} title={t("editor.moreActions")}>
            <MoreVertical className="size-4" />
          </summary>
          <div className="bg-popover text-popover-foreground absolute right-0 z-50 mt-1 flex w-48 flex-col rounded-lg border p-1 shadow-md">
            {githubUrl && (
              <a href={githubUrl} target="_blank" rel="noreferrer" className="hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1.5 text-sm">
                <ExternalLink className="size-4" /> {t("editor.viewOnGithub")}
              </a>
            )}
            {!readOnly && !collection.data && <button type="button" onClick={remove} disabled={status.state === "saving"} className="text-destructive hover:bg-destructive/10 flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm">
              <Trash2 className="size-4" /> {t("media.delete")}
            </button>}
          </div>
        </details>
      )}
    </>
  );

  const setField = (name: string) => (v: any) => $values.setKey(name, v);
  const primary = collection.fields.find((f) => f.name === collection.primary && (f.type === "string" || f.type === "text"));
  const bodies = collection.fields.filter((f) => f.type === "markdown");
  const properties = collection.fields.filter((f) => f !== primary && f.type !== "markdown");
  const phoneStatus = status.message && <p role="status" className={`text-sm sm:hidden ${status.state === "error" ? "text-destructive" : "text-muted-foreground"}`}>{status.message}</p>;
  const filename = !entry && (
    <PropertyRow id="__filename" icon={Text} label={t("media.filename")} required>
      <div className="flex gap-2">
        {locales.length > 1 && <Select aria-label={t("editor.language")} className="w-28 shrink-0" value={lang} onChange={setLang} options={locales.map((l) => ({ value: l, label: l }))} />}
        <input
          id="__filename"
          className={inputClass}
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value);
          }}
          placeholder={`my-entry.${collection.extension}`}
        />
      </div>
      <span className="text-muted-foreground mt-1 block truncate text-xs">{collection.path}/{fullSlug}</span>
    </PropertyRow>
  );

  // Site data (settings, menus…) is a plain form; entries are a writing page.
  const page = collection.data ? (
    <form className="mx-auto flex w-full max-w-3xl flex-col gap-6" onSubmit={(e) => (e.preventDefault(), save())}>
      {phoneStatus}
      {collection.fields.map((field) =>
        field.type === "markdown" ? (
          <div key={field.name}>{renderField(field, values[field.name], setField(field.name), field.name)}</div>
        ) : (
          <FieldRow key={field.name} field={field} id={field.name} onAdd={adder(field, values[field.name], setField(field.name))}>
            {renderField(field, values[field.name], setField(field.name), field.name)}
          </FieldRow>
        ),
      )}
    </form>
  ) : (
    <div className="-m-4 flex items-start md:-m-6">
      <form className="@container/entry min-w-0 flex-1 px-4 py-6 md:px-6 md:py-8" onSubmit={(e) => (e.preventDefault(), save())}>
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
          {phoneStatus}
          {primary && (
            <TitleField
              id={primary.name}
              label={labelOf(primary.name)}
              value={values[primary.name] == null ? "" : String(values[primary.name])}
              readOnly={readOnly}
              onChange={setField(primary.name)}
            />
          )}
          {(properties.length > 0 || filename) && (
            <Collapsible open={propsOpen} onOpenChange={setPropsOpen}>
              <CollapsibleTrigger className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 -ml-1 flex items-center gap-1.5 rounded-md px-1 py-1 text-sm outline-none focus-visible:ring-3">
                <ChevronDown className="size-4 -rotate-90 transition-transform group-data-[state=open]/collapsible:rotate-0" />
                {t("editor.properties")} <span className="text-xs tabular-nums">{properties.length + (filename ? 1 : 0)}</span>
              </CollapsibleTrigger>
              <CollapsibleContent animation="slide" className="-mx-1">
                <div className="flex flex-col gap-2 px-1 pt-2 pb-1">
                  {filename}
                  {properties.map((field) => (
                    <PropertyRow
                      key={field.name}
                      id={field.name}
                      icon={FIELD_ICONS[field.type] ?? Text}
                      label={labelOf(field.name)}
                      required={field.required}
                      onAdd={adder(field, values[field.name], setField(field.name))}
                    >
                      {renderField(field, values[field.name], setField(field.name), field.name)}
                    </PropertyRow>
                  ))}
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}
          {bodies.length > 0 && <hr className="@5xl/entry:-mx-16" />}
          {bodies.map((field) => (
            <div key={field.name}>{renderField(field, values[field.name], setField(field.name), field.name, false, bodies.length === 1)}</div>
          ))}
        </div>
      </form>
      <Collapsible
        open={seoOpen}
        onOpenChange={setSeoOpen}
        className="bg-background fixed inset-y-0 right-0 z-30 max-w-full shrink-0 data-[state=open]:border-l max-lg:data-[state=open]:shadow-xl lg:sticky lg:top-14 lg:z-10 lg:h-[calc(100dvh-3.5rem)]"
      >
        <CollapsibleTrigger
          className={`${squareButtonClass} bg-background absolute top-4 right-4 z-10 size-8 group-data-[state=closed]/collapsible:hidden`}
          aria-label={t("editor.seo.close")}
          title={t("editor.seo.close")}
        >
          <PanelRightClose className="size-4" />
        </CollapsibleTrigger>
        <CollapsibleContent id="entry-seo" animation="side" className="h-full">
          <aside aria-label="SEO" className="h-full w-[min(23rem,100vw)] overflow-y-auto p-4 pt-5">
            <SeoPanel seo={seo} readOnly={readOnly} aiApi={ai ? api : undefined} />
          </aside>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );

  return (
    <>
      {actions ? createPortal(header, actions) : <div className="mb-4 flex justify-end gap-2">{header}</div>}
      {page}
      {picker && (
        <MediaPicker
          api={api}
          libraries={libraries ?? (media ? [{ key: "default", name: t("nav.media"), kind: "repo", ...media }] : [])}
          entryPath={entryPath}
          onClose={() => setPicker(null)}
          onPick={(value) => {
            picker(value);
            setPicker(null);
          }}
        />
      )}
    </>
  );
}

export type PickerLibrary =
  | (LinkSettings & { key: string; name: string; kind: "repo"; files: string[] })
  | { key: string; name: string; kind: "bucket" | "url"; base: string };

/**
 * Image picker in a native <dialog>, one tab per media library: repo files, R2/S3
 * files (listed and uploaded through the bucket API), or a typed URL.
 * `onUpload`: repo libraries get an Upload button too (the caller commits the file); typed paths are then left out,
 * as the caller works with repo files (`onPick`'s second argument).
 */
export function MediaPicker({ api, libraries, entryPath, onPick, onClose, onUpload }: { api: string; libraries: PickerLibrary[]; entryPath: string; onPick: (value: string, file?: string) => void; onClose: () => void; onUpload?: (file: File) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(0);
  const [query, setQuery] = useState("");
  const [custom, setCustom] = useState("");
  const [bucket, setBucket] = useState<{ key: string; files: { key: string; url: string }[] | null; error: string }>({ key: "", files: null, error: "" });
  const [uploading, setUploading] = useState(false);
  useEffect(() => ref.current?.showModal(), []);
  const lib = libraries[tab] as PickerLibrary | undefined;

  // Bucket files load when their tab opens.
  useEffect(() => {
    if (lib?.kind !== "bucket" || bucket.key === lib.key) return;
    setBucket({ key: lib.key, files: null, error: "" });
    fetch(`${api}/bucket?library=${encodeURIComponent(lib.key)}`)
      .then((r) => r.json())
      .then((j) => setBucket({ key: lib.key, files: j.data ?? [], error: j.error ?? "" }))
      .catch((e) => setBucket({ key: lib.key, files: [], error: e.message }));
  }, [lib?.key]);

  const upload = async (file: File) => {
    if (lib?.kind !== "bucket") return;
    setUploading(true);
    const form = new FormData();
    form.set("library", lib.key);
    form.set("file", file);
    const j = await fetch(`${api}/bucket`, { method: "POST", body: form }).then((r) => r.json()).catch((e) => ({ error: e.message }));
    setUploading(false);
    if (j.error) return setBucket((b) => ({ ...b, error: j.error }));
    onPick(j.data.url);
  };

  const q = query.toLowerCase();
  const tiles: { id: string; src: string; label: string; value: string }[] =
    lib?.kind === "repo"
      ? lib.files.filter((f) => IMAGE_RE.test(f) && f.toLowerCase().includes(q)).map((f) => ({ id: f, src: `${api}/raw?path=${encodeURIComponent(f)}`, label: f.slice(lib.input.length + 1), value: toFieldValue(f, entryPath, lib) }))
      : lib?.kind === "bucket"
        ? (bucket.files ?? []).filter((f) => IMAGE_RE.test(f.key) && f.key.toLowerCase().includes(q)).map((f) => ({ id: f.key, src: f.url, label: f.key, value: f.url }))
        : [];
  // "url" libraries may only link inside their prefix.
  const prefix = lib?.kind === "url" ? lib.base : "";
  const customError = custom.trim() && prefix && !custom.trim().startsWith(prefix) ? t("editor.linksStart", { name: lib!.name, prefix }) : "";

  return (
    <dialog ref={ref} onClose={onClose} aria-label={t("editor.selectImage")} className="bg-background text-foreground m-auto w-[min(56rem,calc(100vw-2rem))] rounded-xl border p-0 shadow-lg backdrop:bg-black/50">
      {libraries.length > 1 && (
        <div role="tablist" aria-label={t("editor.libraries")} className="flex gap-1 overflow-x-auto border-b px-3 pt-3">
          {libraries.map((l, i) => (
            <button key={l.key} type="button" role="tab" aria-selected={i === tab} onClick={() => setTab(i)} className={`-mb-px shrink-0 border-b-2 px-3 py-1.5 text-sm ${i === tab ? "border-foreground font-medium" : "text-muted-foreground border-transparent"}`}>
              {l.name}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2 border-b p-3">
        {lib?.kind !== "url" && <input className={inputClass} placeholder={lib ? t("editor.searchIn", { name: lib.name }) : t("editor.searchImages")} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t("editor.searchImages")} autoFocus />}
        {(lib?.kind === "bucket" || (lib?.kind === "repo" && onUpload)) && (
          <label className={`${buttonClass} h-9 cursor-pointer`}>
            {uploading ? t("media.uploading") : t("media.uploadButton")}
            <input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(e) => e.target.files?.[0] && (lib.kind === "repo" ? onUpload!(e.target.files[0]) : upload(e.target.files[0]))} />
          </label>
        )}
        <button type="button" className={`${buttonClass} ml-auto h-9`} onClick={() => ref.current?.close()}>{t("common.cancel")}</button>
      </div>
      {lib?.kind !== "url" && (
        <div className="grid max-h-[60vh] grid-cols-3 gap-2 overflow-y-auto p-3 sm:grid-cols-5">
          {tiles.map((t) => (
            <button key={t.id} type="button" onClick={() => onPick(t.value, t.id)} className="hover:ring-ring flex flex-col gap-1 rounded-lg border p-1 text-left hover:ring-2" title={t.id}>
              <img src={t.src} alt="" loading="lazy" className="aspect-square w-full rounded-md object-cover" />
              <span className="text-muted-foreground truncate text-xs">{t.label}</span>
            </button>
          ))}
          {lib?.kind === "bucket" && bucket.error && <p role="alert" className="text-destructive col-span-full text-sm">{bucket.error}</p>}
          {lib?.kind === "bucket" && !bucket.files && !bucket.error ? (
            <p className="text-muted-foreground col-span-full py-8 text-center text-sm">{t("media.loading")}</p>
          ) : (
            tiles.length === 0 && <p className="text-muted-foreground col-span-full py-8 text-center text-sm">{t("editor.noImages")}</p>
          )}
        </div>
      )}
      {!onUpload && <form className="flex flex-col gap-1 border-t p-3" onSubmit={(e) => (e.preventDefault(), custom.trim() && !customError && onPick(custom.trim()))}>
        <div className="flex items-center gap-2">
          {/* Typed values are stored exactly as entered. */}
          <input className={inputClass} placeholder={prefix ? `${prefix}photo.jpg` : t("editor.urlPlaceholder")} value={custom} onChange={(e) => setCustom(e.target.value)} aria-label={t("editor.imageUrl")} autoFocus={lib?.kind === "url"} />
          <button type="submit" className={`${buttonClass} h-9`} disabled={!!customError}>{t("editor.use")}</button>
        </div>
        {customError && <p className="text-destructive text-xs">{customError}</p>}
      </form>}
    </dialog>
  );
}

/**
 * List items in one box: drag the grip (or use arrow keys on it) to reorder, trash to remove.
 * Object items (e.g. FAQ question + answer) collapse to their first text value.
 */
function ListField({ items, onChange, label, summary, renderItem }: { items: any[]; onChange: (v: any[]) => void; label: string; summary?: (item: any) => string; renderItem: (item: any, i: number) => ReactNode }) {
  const [grab, setGrab] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const count = useRef(items.length);
  // A freshly added object item opens so it can be filled in.
  useEffect(() => {
    if (items.length > count.current) setOpen((s) => new Set(s).add(items.length - 1));
    count.current = items.length;
  }, [items.length]);

  if (!items.length) return null;
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    next.splice(to, 0, next.splice(from, 1)[0]);
    onChange(next);
    setOpen(new Set());
  };
  const toggle = (i: number, on: boolean) => setOpen((s) => { const n = new Set(s); on ? n.add(i) : n.delete(i); return n; });

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border p-2">
      {items.map((item, i) => (
        <div
          key={i}
          draggable={grab === i}
          onDragStart={(e) => (e.dataTransfer.effectAllowed = "move")}
          onDragOver={(e) => grab !== null && (e.preventDefault(), setOver(i))}
          onDrop={(e) => (e.preventDefault(), grab !== null && move(grab, i))}
          onDragEnd={() => (setGrab(null), setOver(null))}
          className={`flex items-start gap-1 rounded-lg ${over === i && grab !== i ? "ring-ring/50 ring-2" : ""} ${grab === i ? "opacity-50" : ""}`}
        >
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground mt-2 cursor-grab rounded active:cursor-grabbing"
            aria-label={t("editor.moveItem", { label, n: i + 1 })}
            title={t("menus.drag")}
            onPointerDown={() => setGrab(i)}
            onPointerUp={() => setGrab(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") (e.preventDefault(), move(i, i + (e.key === "ArrowUp" ? -1 : 1)));
            }}
          >
            <GripVertical className="size-4" />
          </button>
          <div className="min-w-0 flex-1">
            {summary ? (
              <details open={open.has(i)} onToggle={(e) => toggle(i, e.currentTarget.open)} className="group bg-muted/30 rounded-lg border">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
                  <span className={`flex-1 truncate ${summary(item) ? "" : "text-muted-foreground"}`}>{summary(item) || t("editor.item", { label, n: i + 1 })}</span>
                  <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <div className="border-t p-3">{renderItem(item, i)}</div>
              </details>
            ) : (
              renderItem(item, i)
            )}
          </div>
          <button type="button" className="text-muted-foreground hover:text-destructive hover:bg-muted mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={t("editor.removeItem", { label, n: i + 1 })} title={t("configure.remove")}>
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

const FIELD_ICONS: Partial<Record<Field["type"], typeof Text>> = { number: Hash, boolean: ToggleLeft, date: Calendar, select: CircleChevronDown, reference: Link2, image: Image, object: Braces, list: List };

/** useState that this browser remembers. */
function useRemembered(key: string, initial: boolean) {
  const [on, setOn] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? initial : saved === "1";
    } catch {
      return initial;
    }
  });
  const set = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(key, next ? "1" : "0");
    } catch {}
  };
  return [on, set] as const;
}

/** The entry's title as the page's heading: one line of text that wraps and grows. */
function TitleField({ id, label, value, readOnly, onChange }: { id: string; label: string; value: string; readOnly?: boolean; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    void document.fonts?.ready.then(fit);
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, [value]);
  return (
    <textarea
      ref={ref}
      id={id}
      rows={1}
      aria-label={label}
      placeholder={label}
      value={value}
      readOnly={readOnly}
      onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, " "))}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        document.querySelector<HTMLElement>("[data-editorjs-field] [contenteditable=true]")?.focus();
      }}
      className="font-writing placeholder:text-muted-foreground/60 w-full resize-none overflow-hidden bg-transparent text-3xl leading-tight font-medium tracking-tight outline-none md:text-4xl"
    />
  );
}

/** One property of an entry: icon and name on the left, its control on the right (stacked on narrow pages). */
function PropertyRow({ id, icon: Icon, label, required, onAdd, children }: { id: string; icon: typeof Text; label: string; required?: boolean; onAdd?: () => void; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 @2xl/entry:grid-cols-[10rem_minmax(0,1fr)]">
      <div className="text-muted-foreground flex min-h-9 min-w-0 items-center gap-2 self-start text-sm">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <label htmlFor={id} className="truncate" title={label}>
          {label}
          {required && <span className="text-destructive" title={t("configure.required")}> *<span className="sr-only"> {t("configure.required")}</span></span>}
        </label>
        {onAdd && (
          <button type="button" onClick={onAdd} className="hover:bg-muted text-foreground inline-flex size-6 shrink-0 items-center justify-center rounded-md border" aria-label={t("editor.addItemFor", { label })} title={t("editor.addItem")}>
            <Plus className="size-3.5" />
          </button>
        )}
      </div>
      <div className="flex min-h-9 min-w-0 flex-col justify-center">{children}</div>
    </div>
  );
}

function FieldRow({ field, id, onAdd, children }: { field: Field; id: string; onAdd?: () => void; children: ReactNode }) {
  const inline = field.type === "boolean";
  return (
    <div className={inline ? "flex flex-row-reverse items-center justify-end gap-2" : "flex flex-col gap-2"}>
      <label htmlFor={id} className="flex items-center text-sm leading-none font-medium">
        {labelOf(field.name)}
        {onAdd && (
          <button type="button" onClick={onAdd} className="hover:bg-muted ml-2 inline-flex size-6 items-center justify-center rounded-md border" aria-label={t("editor.addItemFor", { label: labelOf(field.name) })} title={t("editor.addItem")}>
            <Plus className="size-3.5" />
          </button>
        )}
        {field.required && <span className="bg-muted text-muted-foreground ml-2 rounded-full px-2 py-0.5 text-xs font-normal">* {t("configure.required")}</span>}
      </label>
      {children}
    </div>
  );
}
