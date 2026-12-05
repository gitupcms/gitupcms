import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Cloud,
  Database,
  ExternalLink,
  FileStack,
  FolderGit2,
  Globe,
  GripVertical,
  Image as ImageIcon,
  Languages,
  Link2,
  Loader2,
  MapPin,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { button, inputClass, sectionLabel } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";
import { t, type Key } from "@/lib/i18n-react";

type FieldType = "string" | "text" | "number" | "boolean" | "date" | "image" | "select" | "reference" | "object" | "list";
type FieldSpec = { name: string; type: FieldType; required?: boolean; options?: string[]; collection?: string; of?: FieldSpec; fields?: FieldSpec[]; default?: unknown; expr?: string };
type Coll = {
  name: string;
  kind: "glob" | "file" | "other";
  base?: string;
  pattern?: string | string[];
  file?: string;
  part?: string;
  single?: string;
  reader?: string;
  editable: boolean;
  exact?: boolean;
  reason: string | null;
  fields: FieldSpec[];
  detected: FieldSpec[];
  entries: number | null;
  folders: string[];
};
/** `manual`: the site sets `routing: "manual"` (its own middleware), so routing options don't apply. */
type I18n = { locales: string[]; defaultLocale: string; prefixDefaultLocale: boolean; manual?: boolean };
type Library = { key: string; name: string; source: "repo" | "url" | { integration: string }; path: string; bucket?: string; link: "site" | "relative" | "cdn" | "custom"; base: string; maxSizeMb: number; types: string[] };
type Settings = { sitemap: string | null; labels: Record<string, { label?: string; description?: string }>; libraries: Library[]; defaultLibrary: string | null; publishing: { mode: "direct" | "review"; requireApproval: boolean; preview?: string } };
type Data = {
  contentPath: string;
  astroPath: string | null;
  shas: { content: string | null; astro: string | null };
  site: string | null;
  i18n: I18n | null;
  detectedI18n: I18n | null;
  collections: Coll[];
  astroSchemas: boolean;
  i18nKit: { installed: boolean; supported: boolean };
  settings: Settings;
  detectedMedia: string[];
  integrations: { key: string; name: string; provider: "r2" | "s3" }[];
  files: string[];
  folders: string[];
};
/**
 * `localize`: collections whose entries move into a folder for the default locale on save.
 * `astroSchemas`: let git track .astro/collections/ (Astro's JSON Schemas) on save.
 * `i18nKit`: add the language switcher and hreflang tags on save.
 */
type Draft = { site: string | null; i18n: I18n | null; collections: Coll[]; settings: Settings; localize: string[]; astroSchemas?: boolean; i18nKit?: boolean };

const SECTIONS = [
  { id: "site", title: "configure.sec.site", subtitle: "configure.sec.site.sub", icon: Globe, color: "text-orange-500", logo: "/icons/astro.ico" },
  { id: "content", title: "nav.content", subtitle: "configure.sec.content.sub", icon: FileStack, color: "text-sky-500" },
  { id: "data", title: "nav.siteData", subtitle: "configure.sec.data.sub", icon: Database, color: "text-amber-500" },
  { id: "languages", title: "home.languages", subtitle: "configure.sec.languages.sub", icon: Languages, color: "text-violet-500" },
  { id: "media", title: "nav.media", subtitle: "configure.sec.media.sub", icon: ImageIcon, color: "text-pink-500" },
  { id: "publishing", title: "configure.sec.publishing", subtitle: "configure.sec.publishing.sub", icon: Rocket, color: "text-emerald-500" },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

const TYPE_KEYS: { value: FieldType; label: Key }[] = [
  { value: "string", label: "configure.type.string" },
  { value: "text", label: "configure.type.text" },
  { value: "number", label: "configure.type.number" },
  { value: "boolean", label: "configure.type.boolean" },
  { value: "date", label: "configure.type.date" },
  { value: "image", label: "configure.type.image" },
  { value: "select", label: "configure.type.select" },
  { value: "reference", label: "configure.type.reference" },
  { value: "list", label: "configure.type.list" },
  { value: "object", label: "configure.type.object" },
];
const types = () => TYPE_KEYS.map((x) => ({ value: x.value, label: t(x.label) }));
/** t() with React nodes (like <code>) in its {placeholders}. */
const tx = (key: Key, nodes: Record<string, ReactNode>) =>
  t(key).split(/\{(\w+)\}/).map((part, i) => (i % 2 ? <Fragment key={i}>{part in nodes ? nodes[part] : `{${part}}`}</Fragment> : part));
const EXTENSIONS = [
  { value: "md", label: ".md  Markdown" },
  { value: "mdx", label: ".mdx  MDX" },
  { value: "mdoc", label: ".mdoc  Markdoc" },
  { value: "json", label: ".json  JSON" },
  { value: "yaml", label: ".yaml  YAML" },
  { value: "toml", label: ".toml  TOML" },
];
const LINKS = [
  { value: "cdn", title: "configure.link.cdn", example: "https://cdn.example.com/photo.jpg" },
  { value: "site", title: "configure.link.site", example: "/photo.jpg" },
  { value: "relative", title: "configure.link.relative", example: "../../assets/photo.jpg" },
  { value: "custom", title: "configure.link.custom", example: "media://photo.jpg" },
] as const;
const NAME = /^[A-Za-z][\w-]{0,63}$/;
const card = "flex flex-col gap-4 rounded-xl border p-4";
const label = "flex flex-col gap-1.5 text-sm font-medium";
const hint = "text-muted-foreground text-xs font-normal";
/** Astro's glob() id for a file: its name without the extension, slugified. */
const fileId = (path: string) => (path.split("/").pop() ?? "").replace(/\.[^.]+$/, "").toLowerCase().replace(/[^\w-]+/g, "-");
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const initialDraft = (d: Data): Draft => {
  const settings = clone(d.settings);
  // No libraries set up yet: the detected media folder is the default one.
  if (!settings.libraries.length) {
    settings.libraries = [{ key: "default", name: "Repository media", source: "repo", path: d.detectedMedia[0] ?? "public/images", link: "site", base: "", maxSizeMb: 0, types: [] }];
    settings.defaultLibrary = "default";
  }
  return { site: d.site, i18n: d.i18n, collections: clone(d.collections), settings, localize: [] };
};

/** "Configure site": Astro's own files (content.config, astro.config) plus CMS settings, edited in one dialog. */
export default function ConfigureSite({ api, section: initialSection, dialogId }: { api: string; section: string | null; dialogId: string }) {
  const [section, setSection] = useState<Section>((SECTIONS.find((s) => s.id === initialSection)?.id ?? "site") as Section);
  const [data, setData] = useState<Data | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [stored, setStored] = useState<Draft | null>(null);
  const storeKey = `gitupcms:configure:${api}`;

  const load = () => {
    setError("");
    fetch(`${api}/config`)
      .then((r) => r.json())
      .then((j) => {
        if (j.error) return setError(j.error);
        setData(j.data);
        setDraft(initialDraft(j.data));
        // Edits left from last time, if the files haven't changed since.
        try {
          const saved = JSON.parse(localStorage.getItem(storeKey) ?? "null");
          if (saved && same(saved.shas, j.data.shas) && !same(saved.draft, initialDraft(j.data))) setStored(saved.draft);
        } catch {}
      })
      .catch((e) => setError(e.message));
  };

  // Loads once, when the dialog first opens.
  const loaded = useRef(false);
  useEffect(() => {
    const root = document.getElementById(dialogId);
    const open = () => {
      if (loaded.current) return;
      loaded.current = true;
      load();
    };
    const onChange = (e: Event) => (e as CustomEvent).detail.open && open();
    const onSection = (e: Event) => setSection((e as CustomEvent).detail as Section);
    root?.addEventListener("dialog:change", onChange);
    document.addEventListener("configure:section", onSection);
    if (initialSection) open();
    return () => {
      root?.removeEventListener("dialog:change", onChange);
      document.removeEventListener("configure:section", onSection);
    };
  }, []);

  const initial = useMemo(() => data && initialDraft(data), [data]);
  const dirty = !!draft && !!initial && !same(draft, initial);
  useEffect(() => {
    if (!data || !draft) return;
    if (dirty) localStorage.setItem(storeKey, JSON.stringify({ shas: data.shas, draft }));
    else localStorage.removeItem(storeKey);
  }, [draft]);

  const close = () => document.getElementById(dialogId)?.dispatchEvent(new CustomEvent("dialog:set", { detail: { open: false } }));
  const update = (fn: (d: Draft) => void) =>
    setDraft((d) => {
      const next = clone(d!);
      fn(next);
      return next;
    });

  const save = async () => {
    if (!data || !draft || !initial) return;
    const bad = draft.collections.find((c) => !NAME.test(c.name) || c.fields.some((f) => !f.name.trim()));
    if (bad) return setError(t("configure.checkNames", { name: bad.name || t("configure.untitled") }));
    const before = new Map(initial.collections.map((c) => [c.name, c]));
    const upsert = draft.collections
      .filter((c) => c.editable && !same(c, before.get(c.name)))
      .map((c) => ({ name: c.name, kind: c.kind, base: c.base, pattern: c.pattern, file: c.file, part: c.part || undefined, single: c.single || undefined, reader: c.reader, fields: before.has(c.name) && same(c.fields, before.get(c.name)!.fields) ? null : c.fields }));
    const remove = initial.collections.filter((c) => !draft.collections.some((d) => d.name === c.name)).map((c) => c.name);
    const body = {
      shas: data.shas,
      upsert,
      remove,
      localize: draft.localize.filter((n) => draft.collections.some((c) => c.name === n)),
      astroSchemas: draft.astroSchemas || undefined,
      i18nKit: (draft.i18nKit && draft.i18n) || undefined,
      site: draft.site !== initial.site ? draft.site : undefined,
      i18n: same(draft.i18n, initial.i18n) ? undefined : draft.i18n,
      settings: same(draft.settings, initial.settings) && same(data.settings, initial.settings) ? undefined : draft.settings,
    };
    setSaving(true);
    setError("");
    const j = await fetch(`${api}/config`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then((r) => r.json())
      .catch((e) => ({ error: e.message }));
    setSaving(false);
    if (j.error) return setError(j.error);
    localStorage.removeItem(storeKey);
    // Collections and the nav come from the new files.
    const url = new URL(location.href);
    url.searchParams.delete("configure");
    location.href = url.href;
  };

  const done: Record<Section, boolean> = {
    site: !!draft?.site,
    content: !!draft?.collections.some((c) => c.kind === "glob"),
    data: !!draft?.collections.some((c) => c.kind === "file"),
    languages: !!draft?.i18n,
    media: !!draft?.settings.libraries.length,
    publishing: true,
  };
  const defaultLibrary = draft?.settings.libraries.find((l) => l.key === draft.settings.defaultLibrary) ?? draft?.settings.libraries[0];
  const repoMedia = !defaultLibrary || defaultLibrary.source === "repo";

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
      <aside className="bg-sidebar flex shrink-0 flex-col border-b md:w-64 md:border-r md:border-b-0">
        <div className="flex h-14 shrink-0 items-center border-b px-4 font-semibold">{t("configure.title")}</div>
        <nav className="flex gap-1 overflow-x-auto p-2 md:flex-col" aria-label={t("configure.sections")}>
          {SECTIONS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              aria-current={section === s.id ? "step" : undefined}
              className="hover:bg-sidebar-accent aria-[current=step]:bg-sidebar-accent flex shrink-0 items-center gap-3 rounded-lg px-2 py-2 text-left"
            >
              <span className={`bg-background flex size-8 shrink-0 items-center justify-center rounded-lg border ${s.color}`}>
                {/* Media stored in the repo shows GitHub's mark (black, inverted in dark mode). */}
                {s.id === "media" && repoMedia ? <img src="/icons/github.svg" alt="" className="size-4 dark:invert" /> : "logo" in s ? <img src={s.logo} alt="" className="size-4" /> : <s.icon className="size-4" />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-medium">
                  <span className="text-muted-foreground mr-1 tabular-nums">{i + 1}.</span>
                  {t(s.title)}
                </span>
                <span className="text-muted-foreground hidden truncate text-xs md:block">{t(s.subtitle)}</span>
              </span>
              {done[s.id] && <Check className="size-4 shrink-0 text-emerald-500" aria-label={t("common.done")} />}
            </button>
          ))}
        </nav>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-6">
          <h2 className="text-lg font-semibold">{t(SECTIONS.find((s) => s.id === section)!.title)}</h2>
          {dirty && <span className="text-muted-foreground text-xs">{t("configure.unsaved")}</span>}
          <button type="button" className={`${button("ghost")} ml-auto`} onClick={close}>{t("common.cancel")}</button>
          <button type="button" className={button("primary")} onClick={save} disabled={!dirty || saving}>
            {saving && <Loader2 className="animate-spin" />} {t("seo.save")}
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {error && <p role="alert" className="border-destructive/40 bg-destructive/5 text-destructive mb-4 rounded-lg border px-3 py-2 text-sm">{error}</p>}
          {stored && (
            <div className="mb-4 flex items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm">
              <span>{t("configure.storedEdits")}</span>
              <button type="button" className={`${button("ghost", "sm")} ml-auto`} onClick={() => (setStored(null), localStorage.removeItem(storeKey))}>{t("configure.discard")}</button>
              <button type="button" className={button("outline", "sm")} onClick={() => (setDraft({ ...stored, localize: stored.localize ?? [] }), setStored(null))}>{t("configure.restoreEdits")}</button>
            </div>
          )}
          {!draft || !data ? (
            !error && <Loader2 className="text-muted-foreground size-5 animate-spin" />
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col gap-6">
              {section === "site" && <SiteSection api={api} draft={draft} update={update} />}
              {section === "content" && <CollectionsSection data={data} draft={draft} update={update} kind="glob" />}
              {section === "data" && <CollectionsSection data={data} draft={draft} update={update} kind="file" />}
              {section === "languages" && <LanguagesSection data={data} draft={draft} update={update} />}
              {section === "media" && <MediaSection data={data} draft={draft} update={update} />}
              {section === "publishing" && <PublishingSection draft={draft} update={update} />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

type SectionProps = { draft: Draft; update: (fn: (d: Draft) => void) => void };

function Intro({ children, file }: { children: ReactNode; file?: string | null }) {
  return (
    <p className="text-muted-foreground text-sm">
      {children}
      {file && (
        <>
          {" "}{tx("configure.savedTo", { file: <code className="text-foreground">{file}</code> })}
        </>
      )}
    </p>
  );
}

function SiteSection({ api, draft, update }: SectionProps & { api: string }) {
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState("");
  let host = "";
  try {
    host = draft.site ? new URL(draft.site).host : "";
  } catch {}
  const discover = async () => {
    setFinding(true);
    setNote("");
    const j = await fetch(`${api}/config?discover=${encodeURIComponent(draft.site ?? "")}`).then((r) => r.json()).catch((e) => ({ error: e.message }));
    setFinding(false);
    if (j.error) return setNote(j.error);
    if (!j.data.sitemap) return setNote(t("configure.noSitemap"));
    update((d) => void (d.settings.sitemap = j.data.sitemap));
  };
  return (
    <>
      <TemplateUpdateBanner api={api} />
      {/* Next to the template update: both rewrite the site through a pull request. */}
      <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
        <p className="max-w-2xl">
          <strong>{t("rewrite.title")}.</strong> {t("rewrite.hint")}
        </p>
        <a href={`${api.replace(/^\/api/, "")}/rewrite`} className={button("outline", "sm")}>
          <Sparkles /> {t("rewrite.open")}
        </a>
      </div>
      <LocationsBanner api={api} />
      <Intro>{tx("configure.siteIntro", { site: <code>site</code> })}</Intro>
      <div className="overflow-hidden rounded-xl border">
        <div className="bg-muted/60 flex items-center gap-2 border-b px-3 py-2">
          <span className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="bg-muted-foreground/30 size-2.5 rounded-full" />)}</span>
          <span className="bg-background text-muted-foreground mx-auto flex w-full max-w-sm items-center justify-center gap-1.5 truncate rounded-md px-3 py-1 text-xs">
            <Globe className="size-3" /> {host || "your-site.com"}
          </span>
        </div>
        <div className="flex h-24 flex-col gap-2 p-4">
          <span className="bg-muted h-3 w-1/3 rounded" />
          <span className="bg-muted h-2 w-2/3 rounded" />
          <span className="bg-muted h-2 w-1/2 rounded" />
        </div>
      </div>
      <label className={label}>
        {t("configure.websiteUrl")}
        <span className="flex gap-2">
          <input className={`${inputClass} h-9`} type="url" placeholder="https://example.com" value={draft.site ?? ""} onChange={(e) => update((d) => void (d.site = e.target.value || null))} />
          {draft.site && (
            <a href={draft.site} target="_blank" rel="noreferrer" className={button("outline", "icon")} aria-label={t("configure.openWebsite")} title={t("configure.openWebsite")}>
              <ExternalLink />
            </a>
          )}
        </span>
      </label>
      <label className={label}>
        {t("seo.kind.sitemap")}
        <span className="flex gap-2">
          <input className={`${inputClass} h-9`} type="url" placeholder="https://example.com/sitemap-index.xml" value={draft.settings.sitemap ?? ""} onChange={(e) => update((d) => void (d.settings.sitemap = e.target.value || null))} />
          <button type="button" className={button("outline")} onClick={discover} disabled={!draft.site || finding}>
            {finding ? <Loader2 className="animate-spin" /> : <Search />} {t("configure.discoverSitemap")}
          </button>
        </span>
        {note && <span className="text-destructive text-xs font-normal">{note}</span>}
      </label>
    </>
  );
}

// Files the site has its own version of; "already in the site" needs no word.
const isEdit = (s: { reason: string }) => s.reason !== "already in the site";

/** A newer version of the template the site was made from: opens the pull request that brings it in. */
/** "Add location pages", only when the site's template has a locations collection and route (asked from the endpoint). */
function LocationsBanner({ api }: { api: string }) {
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    fetch(`${api}/locations`)
      .then((r) => r.json())
      .then((j) => setSupported(Boolean(j.data?.supported)))
      .catch(() => {});
  }, [api]);
  if (!supported) return null;
  return (
    <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
      <p className="max-w-2xl">
        <strong>{t("locations.title")}.</strong> {t("locations.hint")}
      </p>
      <a href={`${api.replace(/^\/api/, "")}/locations`} className={button("outline", "sm")}>
        <MapPin /> {t("locations.open")}
      </a>
    </div>
  );
}

function TemplateUpdateBanner({ api }: { api: string }) {
  const [info, setInfo] = useState<{ template: string; to: string; update: string[]; add: string[]; remove: string[]; skipped: { path: string; reason: string }[] } | null>(null);
  const [state, setState] = useState<{ busy?: boolean; error?: string; pr?: { number: number; url: string } }>({});
  useEffect(() => {
    fetch(`${api}/template-update`)
      .then((r) => r.json())
      .then((j) => (j.data?.available || j.data?.skipped?.some(isEdit)) && setInfo(j.data))
      .catch(() => {});
  }, [api]);
  // Dismissing is remembered per template version, so the next template change speaks up again.
  const key = `template-notice:${api}`;
  const [hidden, setHidden] = useState<string | null>(null);
  useEffect(() => setHidden(localStorage.getItem(key)), [key]);
  if (!info) return null;
  const open = async () => {
    setState({ busy: true });
    try {
      const res = await fetch(`${api}/template-update`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? res.statusText);
      setState({ pr: body.data.review });
    } catch (e: any) {
      setState({ error: e.message });
    }
  };
  const changed = info.update.length + info.add.length + info.remove.length;
  const kept = info.skipped.filter(isEdit);
  if (!changed)
    return hidden === info.to ? null : (
      <div className="bg-muted/40 flex items-start justify-between gap-3 rounded-lg border p-3 text-sm">
        <div>
        <p>
          <strong>{t("configure.tpl.noUntouched")}</strong> {kept.length === 1 ? t("configure.tpl.keptOne") : t("configure.tpl.keptMany", { n: kept.length })}
        </p>
        <ul className="text-muted-foreground mt-1 list-inside list-disc text-xs">
          {kept.map((k) => (
            <li key={k.path}>
              <code>{k.path}</code>
            </li>
          ))}
        </ul>
        </div>
        <button
          type="button"
          className={button("ghost", "sm")}
          onClick={() => {
            localStorage.setItem(key, info.to);
            setHidden(info.to);
          }}
        >
          {t("configure.dismiss")}
        </button>
      </div>
    );
  return (
    <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
      {state.pr ? (
        <p>
          {tx("configure.tpl.prOpened", {
            pr: (
              <a className="underline" href={state.pr.url} target="_blank" rel="noopener">
                #{state.pr.number}
              </a>
            ),
          })}
        </p>
      ) : (
        <>
          <p className="max-w-2xl">
            <strong>{t("configure.tpl.available")}</strong> {changed === 1 ? t("configure.tpl.filesOne", { template: info.template }) : t("configure.tpl.filesMany", { n: changed, template: info.template })}
            {kept.length ? (kept.length === 1 ? t("configure.tpl.keptSuffixOne") : t("configure.tpl.keptSuffixMany", { n: kept.length })) : ""}. {t("configure.tpl.untouched")}
          </p>
          <div className="flex items-center gap-2">
            {state.error && <span role="alert" className="text-destructive text-xs">{state.error}</span>}
            <button type="button" className={button("primary", "sm")} disabled={state.busy} onClick={open}>
              {state.busy ? t("configure.opening") : t("configure.openPr")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const extOf = (pattern: string) => pattern.match(/\*\.([a-z]+)$/)?.[1] ?? null;
const fieldCount = (n: number) => t(n === 1 ? "configure.fieldsOne" : "configure.fieldsMany", { n });
const entryCount = (n: number) => t(n === 1 ? "configure.entriesOne" : "configure.entriesMany", { n });

function CollectionsSection({ data, draft, update, kind }: SectionProps & { data: Data; kind: "glob" | "file" }) {
  const list = draft.collections.map((c, i) => [c, i] as const).filter(([c]) => (kind === "glob" ? c.kind !== "file" : c.kind === "file"));
  const names = draft.collections.map((c) => c.name);
  const add = () =>
    update((d) => {
      let n = 1;
      const base = kind === "glob" ? "posts" : "navigation";
      while (names.includes(n === 1 ? base : `${base}${n}`)) n++;
      const name = n === 1 ? base : `${base}${n}`;
      d.collections.push(
        kind === "glob"
          ? { name, kind, base: `src/content/${name}`, pattern: "**/*.md", editable: true, reason: null, fields: [{ name: "title", type: "string", required: true }], detected: [], entries: 0, folders: [] }
          : { name, kind, file: `src/data/${name}.json`, editable: true, reason: null, fields: [{ name: "label", type: "string", required: true }], detected: [], entries: null, folders: [] },
      );
    });
  const total = list.reduce((n, [c]) => n + (c.entries ?? 0), 0);
  return (
    <>
      {kind === "glob" ? (
        <Intro file={data.contentPath}>{tx("configure.contentIntro", { glob: <code>glob()</code> })}</Intro>
      ) : (
        <Intro file={data.contentPath}>{tx("configure.dataIntro", { file: <code>file()</code> })}</Intro>
      )}
      {kind === "glob" && list.length > 0 && (
        <div className="bg-muted/40 flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border px-4 py-3 text-sm">
          <span>{tx(list.length === 1 ? "configure.collectionsOne" : "configure.collectionsMany", { n: <span className="font-semibold tabular-nums">{list.length}</span> })}</span>
          <span>{tx(total === 1 ? "configure.entriesOne" : "configure.entriesMany", { n: <span className="font-semibold tabular-nums">{total}</span> })}</span>
          <span className="text-muted-foreground">{fieldCount(list.reduce((n, [c]) => n + c.fields.length, 0))}</span>
        </div>
      )}
      {!list.length && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center">
          {kind === "glob" ? <FileStack className="text-muted-foreground size-6" /> : <Database className="text-muted-foreground size-6" />}
          <p className="font-medium">{kind === "glob" ? t("configure.noCollections") : t("configure.noData")}</p>
          <p className="text-muted-foreground text-sm">{kind === "glob" ? t("configure.noCollectionsHint") : t("configure.noDataHint")}</p>
        </div>
      )}
      {list.map(([c, i]) => (
        <CollectionCard key={i} data={data} draft={draft} c={c} isNew={!data.collections.some((x) => x.name === c.name && x.kind === c.kind) || false} set={(fn) => update((d) => fn(d.collections[i]))} remove={() => update((d) => void d.collections.splice(i, 1))} setLabels={(l) => update((d) => void (d.settings.labels[c.name] = l))} trackSchemas={() => update((d) => void (d.astroSchemas = true))} />
      ))}
      <button type="button" className={`${button("outline")} self-start`} onClick={add}>
        <Plus /> {kind === "glob" ? t("configure.addCollection") : t("configure.addData")}
      </button>
    </>
  );
}

function CollectionCard({ data, draft, c, isNew, set, remove, setLabels, trackSchemas }: { data: Data; draft: Draft; c: Coll; isNew: boolean; set: (fn: (c: Coll) => void) => void; remove: () => void; setLabels: (l: { label?: string; description?: string }) => void; trackSchemas: () => void }) {
  const [open, setOpen] = useState(isNew);
  const labels = draft.settings.labels[c.name] ?? {};
  const pattern = typeof c.pattern === "string" ? c.pattern : "";
  const ext = extOf(pattern);
  const grouped = pattern.startsWith("**/");
  const simple = /^(\*\*\/)?\*\.[a-z]+$/.test(pattern);
  const others = draft.collections.filter((x) => x.kind !== "file").map((x) => x.name);
  const ro = !c.editable;
  return (
    <section className="rounded-xl border">
      <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        {c.kind === "file" ? <Database className="size-4 text-amber-500" /> : <FileStack className="size-4 text-sky-500" />}
        <span className="flex min-w-0 flex-col">
          <span className="font-medium">{labels.label || c.name}</span>
          <span className="text-muted-foreground truncate font-mono text-xs">{c.kind === "file" ? c.file : `${c.base ?? ""}/${[c.pattern ?? ""].flat().join(", ")}`}</span>
        </span>
        {c.entries != null && <span className="text-muted-foreground ml-auto text-xs tabular-nums">{entryCount(c.entries)}</span>}
        <ChevronDown className={`text-muted-foreground size-4 shrink-0 transition-transform ${c.entries == null ? "ml-auto" : ""} ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="flex flex-col gap-4 border-t p-4">
          {ro && (
            <div className="bg-muted text-muted-foreground flex flex-col gap-2 rounded-lg px-3 py-2 text-xs">
              <p>{tx("configure.readOnly", { reason: c.reason, file: <code>{data.contentPath}</code> })}</p>
              {c.exact ? (
                <p>{t("configure.exactSchema")}</p>
              ) : (
                c.kind !== "other" &&
                !data.astroSchemas && (
                  <p className="flex flex-wrap items-center gap-2">
                    {draft.astroSchemas ? (
                      <>{tx("configure.schemasSaving", { dir: <code>.astro/collections/</code>, sync: <code>astro sync</code>, dev: <code>astro dev</code> })}</>
                    ) : (
                      <>
                        {t("configure.fieldsGuessed")}
                        <button type="button" className={button("outline", "sm")} onClick={trackSchemas}>
                          {t("configure.useSchemas")}
                        </button>
                      </>
                    )}
                  </p>
                )
              )}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>
              {t("general.name")}
              <input className={`${inputClass} h-9 font-mono`} value={c.name} disabled={!isNew} onChange={(e) => set((x) => void (x.name = e.target.value))} />
              <span className={hint}>{c.kind === "file" ? t("configure.nameHintFile") : t("configure.nameHintGlob")}</span>
            </label>
            <label className={label}>
              {t("configure.displayLabel")}
              <input className={`${inputClass} h-9`} placeholder={c.name} value={labels.label ?? ""} onChange={(e) => setLabels({ ...labels, label: e.target.value })} />
            </label>
            <label className={`${label} sm:col-span-2`}>
              {t("seo.kind.description")}
              <input className={`${inputClass} h-9`} value={labels.description ?? ""} onChange={(e) => setLabels({ ...labels, description: e.target.value })} />
            </label>
          </div>
          {c.kind === "glob" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className={label}>
                {t("configure.collectionType")}
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { flat: true, title: t("configure.flat"), text: t("configure.flatHint") },
                    { flat: false, title: t("configure.grouped"), text: t("configure.groupedHint") },
                  ].map((o) => (
                    <button key={String(o.flat)} type="button" disabled={ro || !simple} onClick={() => set((x) => void (x.pattern = `${o.flat ? "" : "**/"}*.${ext ?? "md"}`))} className={`rounded-lg border p-2 text-left text-sm disabled:opacity-60 ${simple && grouped !== o.flat ? "border-blue-500 bg-blue-500/5" : "hover:bg-muted"}`}>
                      <span className="block font-medium">{o.title}</span>
                      <span className={hint}>{o.text}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className={label}>
                {t("configure.gitPath")}
                <input className={`${inputClass} h-9 font-mono`} value={c.base ?? ""} disabled={ro} onChange={(e) => set((x) => void (x.base = e.target.value.replace(/^\.?\//, "")))} />
                <span className={hint}>{t("configure.gitPathHint")}</span>
              </label>
              <div className={label}>
                {t("configure.fileExtension")}
                <Select value={ext ?? ""} disabled={ro || !simple} onChange={(v) => set((x) => void (x.pattern = `${grouped ? "**/" : ""}*.${v}`))} options={simple ? EXTENSIONS : [{ value: "", label: t("configure.severalExt") }]} />
              </div>
              <label className={label}>
                {t("configure.filenamePattern")}
                <input className={`${inputClass} h-9 font-mono`} value={pattern} disabled={ro} onChange={(e) => set((x) => void (x.pattern = e.target.value))} />
                <span className={hint}>
                  {tx("configure.example", { code: <code>{c.base}/{grouped ? "2025/" : ""}my-post.{ext ?? "md"}</code> })}
                </span>
              </label>
            </div>
          )}
          {c.kind === "file" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={`${label} sm:col-span-2`}>
                {t("configure.dataFile")}
                <input className={`${inputClass} h-9 font-mono`} list="configure-data-files" placeholder={t("configure.chooseFile")} value={c.file ?? ""} disabled={ro} onChange={(e) => set((x) => void (x.file = e.target.value))} />
                <datalist id="configure-data-files">{data.files.map((f) => <option key={f} value={f} />)}</datalist>
                <span className={hint}>{t("configure.dataFileHint")}</span>
              </label>
              <label className={label}>
                {t("configure.partOfFile")}
                <input className={`${inputClass} h-9 font-mono`} placeholder={t("configure.wholeFile")} value={c.part ?? ""} disabled={ro || (!c.file?.endsWith(".json") && !c.part)} onChange={(e) => set((x) => void (x.part = e.target.value || undefined))} />
                <span className={hint}>{tx("configure.partHint", { nav: <code>nav</code> })}</span>
              </label>
              <label className={label}>
                {t("configure.shape")}
                <Select
                  value={c.single ? "single" : "list"}
                  disabled={ro}
                  onChange={(v) => set((x) => void (x.single = v === "single" ? (x.file?.endsWith(".json") ? x.name : fileId(x.file ?? "")) : undefined))}
                  options={[{ value: "list", label: t("configure.shapeList") }, { value: "single", label: t("configure.shapeSingle") }]}
                />
                {c.single && !c.part && <span className={hint}>{tx("configure.entryId", { id: <code>{c.single}</code> })}</span>}
              </label>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className={sectionLabel}>{c.kind === "file" ? t("configure.fields") : t("configure.frontmatter")}</span>
              {!ro && c.detected.length > 0 && (
                <button type="button" className={`${button("ghost", "sm")} ml-auto`} onClick={() => set((x) => void x.fields.push(...clone(c.detected.filter((f) => !x.fields.some((y) => y.name === f.name)))))}>
                  <Sparkles /> {t("configure.autoDetect")}
                </button>
              )}
            </div>
            {!c.fields.length && <p className="text-muted-foreground text-xs">{t("configure.noSchema")}</p>}
            <FieldsEditor fields={c.fields} collections={others} readOnly={ro} onChange={(fields) => set((x) => void (x.fields = fields))} />
          </div>
          {!ro && (
            <button type="button" className={`${button("destructive", "sm")} self-end`} onClick={() => confirm(t("configure.confirmRemove", { name: c.name })) && remove()}>
              <Trash2 /> {t("configure.remove")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Field rows: drag to reorder, name, type, required, details, delete. A changed field loses its original zod source. */
function FieldsEditor({ fields, collections, readOnly, onChange, depth = 0 }: { fields: FieldSpec[]; collections: string[]; readOnly: boolean; onChange: (f: FieldSpec[]) => void; depth?: number }) {
  const [open, setOpen] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const edit = (i: number, patch: Partial<FieldSpec>) => onChange(fields.map((f, j) => (j === i ? { ...f, ...patch, expr: undefined } : f)));
  const move = (from: number, to: number) => {
    const next = [...fields];
    next.splice(to, 0, next.splice(from, 1)[0]);
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-1.5">
        {fields.map((f, i) => (
          <li
            key={i}
            draggable={!readOnly}
            onDragStart={() => setDrag(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => drag !== null && drag !== i && move(drag, i)}
            className="rounded-lg border"
          >
            <div className="flex items-center gap-2 p-1.5">
              {!readOnly && <GripVertical className="text-muted-foreground size-4 shrink-0 cursor-grab" aria-hidden />}
              <input className={`${inputClass} h-8 flex-1 font-mono`} aria-label={t("configure.fieldName")} placeholder="field_name" value={f.name} disabled={readOnly} onChange={(e) => onChange(fields.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <Select className="w-36" size="sm" aria-label={t("configure.fieldType")} value={f.type} disabled={readOnly} onChange={(v) => edit(i, { type: v as FieldType, ...(v === "list" ? { of: f.of ?? { name: "item", type: "string" } } : {}) })} options={types()} />
              <label className="flex shrink-0 items-center gap-1.5 text-xs">
                <input type="checkbox" className="size-4 accent-current" checked={!!f.required} disabled={readOnly} onChange={(e) => edit(i, { required: e.target.checked })} />
                {t("configure.required")}
              </label>
              <button type="button" className={button("ghost", "icon")} onClick={() => setOpen(open === i ? null : i)} aria-label={t("configure.fieldDetails")} aria-expanded={open === i}>
                <ChevronDown className={open === i ? "rotate-180" : ""} />
              </button>
              {!readOnly && (
                <button type="button" className={button("ghost", "icon")} onClick={() => onChange(fields.filter((_, j) => j !== i))} aria-label={t("integrations.delete", { name: f.name })}>
                  <Trash2 />
                </button>
              )}
            </div>
            {open === i && (
              <div className="bg-muted/30 flex flex-col gap-3 border-t p-3 text-sm">
                {f.expr && <p className={hint}>{tx("configure.definedInCode", { expr: <code>{f.expr}</code> })}</p>}
                {f.type === "select" && (
                  <label className={label}>
                    {t("configure.choices")}
                    <input className={`${inputClass} h-8`} placeholder="news, guide" value={(f.options ?? []).join(", ")} disabled={readOnly} onChange={(e) => edit(i, { options: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
                  </label>
                )}
                {f.type === "reference" && (
                  <label className={label}>
                    {t("configure.collection")}
                    <Select value={f.collection ?? ""} disabled={readOnly} onChange={(v) => edit(i, { collection: v })} options={[{ value: "", label: t("configure.pickCollection") }, ...collections.map((c) => ({ value: c, label: c }))]} />
                  </label>
                )}
                {f.type === "list" && (
                  <label className={label}>
                    {t("configure.eachItem")}
                    <Select value={f.of?.type ?? "string"} disabled={readOnly} onChange={(v) => edit(i, { of: { name: "item", type: v as FieldType, fields: v === "object" ? (f.of?.fields ?? []) : undefined } })} options={types().filter((x) => x.value !== "list")} />
                  </label>
                )}
                {(f.type === "object" || (f.type === "list" && f.of?.type === "object")) && depth < 3 && (
                  <FieldsEditor
                    depth={depth + 1}
                    fields={(f.type === "object" ? f.fields : f.of?.fields) ?? []}
                    collections={collections}
                    readOnly={readOnly}
                    onChange={(sub) => edit(i, f.type === "object" ? { fields: sub } : { of: { ...f.of!, fields: sub } })}
                  />
                )}
                {!["select", "reference", "list", "object"].includes(f.type) && !f.expr && <p className={hint}>{t("configure.noOptions")}</p>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <button type="button" className={`${button("outline", "sm")} self-start`} onClick={() => (onChange([...fields, { name: "", type: "string", required: false }]), setOpen(fields.length))}>
          <Plus /> {t("configure.addField")}
        </button>
      )}
    </div>
  );
}

function LanguagesSection({ data, draft, update }: SectionProps & { data: Data }) {
  const [locale, setLocale] = useState("");
  const i18n = draft.i18n;
  const addLocale = () => {
    const code = locale.trim();
    if (!/^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})*$/.test(code) || i18n?.locales.includes(code)) return;
    update((d) => void d.i18n!.locales.push(code));
    setLocale("");
  };
  const name = (code: string) => {
    try {
      return new Intl.DisplayNames([document.documentElement.lang || "en"], { type: "language" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  return (
    <>
      <Intro>{tx("configure.langIntro", { i18n: <code>i18n</code> })}</Intro>
      {i18n && (
        <div className="bg-muted/40 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm">
          <span className="bg-background rounded-md border px-2 py-0.5 font-mono text-xs uppercase">{i18n.defaultLocale}</span>
          <span className="font-medium">{name(i18n.defaultLocale)}</span>
          <span className="text-muted-foreground">{t("home.default")}</span>
          <span className="text-muted-foreground ml-auto font-mono text-xs">{i18n.prefixDefaultLocale ? `/${i18n.defaultLocale}/hello` : "/hello"}</span>
        </div>
      )}
      <label className="flex items-start gap-3 rounded-xl border p-4 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-current" checked={!!i18n} onChange={(e) => update((d) => void (d.i18n = e.target.checked ? clone(data.detectedI18n ?? { locales: ["en"], defaultLocale: "en", prefixDefaultLocale: false }) : null))} />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{t("home.byLocale")}</span>
          <span className={hint}>{t("configure.turnsOnI18n")}</span>
          {!i18n && data.detectedI18n && <span className={hint}>{t("configure.foundLocales", { locales: data.detectedI18n.locales.join(", ") })}</span>}
        </span>
      </label>
      {i18n && (
        <div className={card}>
          <div className={label}>
            {t("home.locales")}
            <div className="flex flex-wrap items-center gap-1.5">
              {i18n.locales.map((l) => (
                <span key={l} className="bg-muted inline-flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-xs">
                  {l} <span className="text-muted-foreground">{name(l)}</span>
                  {l !== i18n.defaultLocale && (
                    <button type="button" className="hover:bg-background rounded-full p-0.5" aria-label={t("home.removeLocale", { l })} onClick={() => update((d) => void (d.i18n!.locales = d.i18n!.locales.filter((x) => x !== l)))}>
                      <X className="size-3" />
                    </button>
                  )}
                </span>
              ))}
              <input className={`${inputClass} h-7 w-28 text-xs`} placeholder={t("configure.addLocale")} value={locale} onChange={(e) => setLocale(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addLocale())} onBlur={addLocale} />
            </div>
          </div>
          <label className={label}>
            {t("home.defaultLocale")}
            <Select value={i18n.defaultLocale} onChange={(v) => update((d) => void (d.i18n!.defaultLocale = v))} options={i18n.locales.map((l) => ({ value: l, label: `${l} — ${name(l)}` }))} />
          </label>
          {!i18n.manual && i18n.locales.length > 1 && (data.i18nKit.installed ? (
            <p className={hint}>{tx("configure.kitInstalled", { dir: <code>src/components/i18n/</code> })}</p>
          ) : data.i18nKit.supported ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-current" checked={!!draft.i18nKit} onChange={(e) => update((d) => void (d.i18nKit = e.target.checked))} />
              <span className="flex flex-col gap-0.5">
                {t("configure.addKit")}
                <span className={hint}>
                  {tx("configure.addKitHint", { hreflang: <code>&lt;Hreflang /&gt;</code>, file: <code>LanguageSwitcher.astro</code>, dir: <code>src/components/i18n/</code>, tag: <code>&lt;LanguageSwitcher /&gt;</code> })}
                </span>
              </span>
            </label>
          ) : (
            <p className={hint}>{t("configure.kitNeedsAstro")}</p>
          ))}
          {i18n.manual ? (
            <p className={hint}>{tx("configure.manualRouting", { manual: <code>"manual"</code> })}</p>
          ) : (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-current" checked={i18n.prefixDefaultLocale} onChange={(e) => update((d) => void (d.i18n!.prefixDefaultLocale = e.target.checked))} />
              {t("home.prefix")}
            </label>
          )}
        </div>
      )}
      {i18n && (
        <div className="flex flex-col gap-2">
          <span className={sectionLabel}>{t("configure.collectionPaths")}</span>
          {draft.collections.filter((c) => c.kind === "glob").map((c) => {
            const aware = c.folders.some((f) => i18n.locales.includes(f));
            const moving = draft.localize.includes(c.name);
            const toggle = () =>
              update((d) => {
                const coll = d.collections.find((x) => x.name === c.name)!;
                if (moving) {
                  d.localize = d.localize.filter((n) => n !== c.name);
                  coll.pattern = data.collections.find((x) => x.name === c.name)?.pattern ?? coll.pattern;
                } else {
                  d.localize.push(c.name);
                  // Entries in subfolders must still load: "*.md" -> "**/*.md".
                  if (typeof coll.pattern === "string" && !coll.pattern.startsWith("**/")) coll.pattern = `**/${coll.pattern}`;
                }
              });
            return (
              <div key={c.name} className="flex flex-col gap-1 rounded-lg border px-3 py-2 text-sm">
                <div className="flex items-center gap-3">
                  <span className="font-medium">{c.name}</span>
                  <code className="text-muted-foreground truncate text-xs">{aware || moving ? `${c.base}/{locale}/…` : `${c.base}/…`}</code>
                  {aware ? (
                    <span className="ml-auto rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-600 dark:text-emerald-400">{t("configure.localeAware")}</span>
                  ) : c.editable ? (
                    <button type="button" className={`${button(moving ? "ghost" : "outline", "sm")} ml-auto`} onClick={toggle}>{moving ? t("seo.undo") : t("configure.enable")}</button>
                  ) : (
                    <span className="text-muted-foreground ml-auto text-xs" title={t("configure.oneLanguageTitle", { path: `${c.base}/<locale>/` })}>{t("configure.oneLanguage")}</span>
                  )}
                </div>
                {moving && (
                  <p className={hint}>
                    {tx(c.entries == null ? "configure.movingAll" : c.entries === 1 ? "configure.movingOne" : "configure.movingMany", {
                      n: c.entries,
                      dir: <code>{c.base}/{i18n.defaultLocale}/</code>,
                      from: <code>post</code>,
                      to: <code>{i18n.defaultLocale}/post</code>,
                    })}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function MediaSection({ data, draft, update }: SectionProps & { data: Data }) {
  const libs = draft.settings.libraries;
  const def = libs.find((l) => l.key === draft.settings.defaultLibrary) ?? libs[0];
  const sample = def ? exampleLink(def, "photo.jpg") : "";
  const addRepo = () =>
    update((d) => {
      let n = d.settings.libraries.length + 1;
      while (d.settings.libraries.some((l) => l.key === `media-${n}`)) n++;
      d.settings.libraries.push({ key: `media-${n}`, name: "Repository media", source: "repo", path: "public/uploads", link: "site", base: "", maxSizeMb: 0, types: [] });
    });
  const addUrl = () =>
    update((d) => {
      let n = 1;
      while (d.settings.libraries.some((l) => l.key === `external${n > 1 ? `-${n}` : ""}`)) n++;
      d.settings.libraries.push({ key: `external${n > 1 ? `-${n}` : ""}`, name: "External URLs", source: "url", path: "", link: "cdn", base: "", maxSizeMb: 0, types: [] });
    });
  const addBucket = (integration: string) =>
    update((d) => {
      const i = data.integrations.find((x) => x.key === integration)!;
      let key = i.key;
      for (let n = 2; d.settings.libraries.some((l) => l.key === key); n++) key = `${i.key}-${n}`;
      d.settings.libraries.push({ key, name: i.name, source: { integration }, path: "", bucket: "", link: "cdn", base: "", maxSizeMb: 0, types: [] });
    });
  return (
    <>
      <Intro>{t("configure.mediaIntro")}</Intro>
      {def && (
        <div className="bg-muted/40 flex flex-col gap-3 rounded-xl border p-4 text-sm">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span className="bg-background rounded-lg border px-3 py-1.5">{t("configure.flowUpload")}</span>
            <ArrowRight className="text-muted-foreground size-4" />
            <span className="bg-background flex items-center gap-1.5 rounded-lg border px-3 py-1.5">{def.source === "repo" ? <FolderGit2 className="size-4" /> : def.source === "url" ? <Link2 className="size-4" /> : <Cloud className="size-4" />}{def.source === "repo" ? t("configure.yourRepo") : def.name}</span>
            <ArrowRight className="text-muted-foreground size-4" />
            <span className="bg-background flex items-center gap-1.5 rounded-lg border px-3 py-1.5"><ImageIcon className="size-4" /> {t("configure.flowImage")}</span>
          </div>
          <p className="text-muted-foreground text-center text-xs">
            {def.source === "url"
              ? tx("configure.urlFlow", { sample: <code>{sample}</code> })
              : tx("configure.uploadFlow", {
                  file: <code>photo.jpg</code>,
                  path: <code>{def.source === "repo" ? `${def.path}/photo.jpg` : `${def.bucket || "bucket"}/${def.path ? `${def.path}/` : ""}photo.jpg`}</code>,
                  sample: <code>{sample}</code>,
                })}
          </p>
        </div>
      )}
      {libs.map((l, i) => {
        const set = (fn: (l: Library) => void) => update((d) => fn(d.settings.libraries[i]));
        const isDefault = l.key === def?.key;
        return (
          <section key={i} className={card}>
            <div className="flex items-center gap-2">
              {l.source === "repo" ? <FolderGit2 className="size-4" /> : l.source === "url" ? <Link2 className="size-4" /> : <Cloud className="size-4 text-orange-500" />}
              <span className="font-medium">{l.name || l.key}</span>
              {isDefault ? <span className="bg-muted rounded-full px-2 py-0.5 text-xs">{t("configure.default")}</span> : <button type="button" className={button("ghost", "sm")} onClick={() => update((d) => void (d.settings.defaultLibrary = l.key))}>{t("configure.makeDefault")}</button>}
              <button type="button" className={`${button("ghost", "icon")} ml-auto`} aria-label={t("configure.removeName", { name: l.name || l.key })} onClick={() => update((d) => { d.settings.libraries.splice(i, 1); if (d.settings.defaultLibrary === l.key) d.settings.defaultLibrary = d.settings.libraries[0]?.key ?? null; })}>
                <Trash2 />
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className={label}>{t("general.name")}<input className={`${inputClass} h-9`} value={l.name} onChange={(e) => set((x) => void (x.name = e.target.value))} /></label>
              <label className={label}>{t("configure.key")}<input className={`${inputClass} h-9 font-mono`} value={l.key} onChange={(e) => set((x) => void (x.key = e.target.value.toLowerCase()))} /></label>
              {l.source === "url" ? (
                <label className={label}>
                  {t("configure.urlPrefix")}
                  <input className={`${inputClass} h-9 font-mono`} placeholder={t("configure.urlPrefixPh")} value={l.base} onChange={(e) => set((x) => void (x.base = e.target.value))} />
                </label>
              ) : l.source === "repo" ? (
                <label className={label}>
                  {t("configure.storagePath")}
                  <input className={`${inputClass} h-9 font-mono`} list="configure-folders" value={l.path} onChange={(e) => set((x) => void (x.path = e.target.value.replace(/^\/+|\/+$/g, "")))} />
                  <datalist id="configure-folders">{data.folders.map((f) => <option key={f} value={f} />)}</datalist>
                </label>
              ) : (
                <label className={label}>
                  {t("configure.storage")}
                  <Select value={(l.source as { integration: string }).integration} onChange={(v) => set((x) => void (x.source = { integration: v }))} options={data.integrations.map((x) => ({ value: x.key, label: `${x.name} (${x.provider.toUpperCase()})` }))} />
                </label>
              )}
              {typeof l.source === "object" && (
                <>
                  <label className={label}>{t("configure.bucket")}<input className={`${inputClass} h-9 font-mono`} value={l.bucket ?? ""} onChange={(e) => set((x) => void (x.bucket = e.target.value))} /></label>
                  <label className={label}>{t("configure.bucketFolder")}<input className={`${inputClass} h-9 font-mono`} placeholder={t("configure.topLevel")} value={l.path} onChange={(e) => set((x) => void (x.path = e.target.value.replace(/^\/+|\/+$/g, "")))} /></label>
                  <label className={label}>{t("configure.publicUrl")}<input className={`${inputClass} h-9`} placeholder="https://cdn.example.com" value={l.base} onChange={(e) => set((x) => void (x.base = e.target.value))} /></label>
                </>
              )}
            </div>
            {l.source === "repo" && (
              <div className="flex flex-col gap-2">
                <span className={sectionLabel}>{t("configure.linkLook")}</span>
                <div className="grid gap-2 sm:grid-cols-2">
                  {LINKS.map((k) => (
                    <label key={k.value} className={`flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 text-sm ${l.link === k.value ? "border-blue-500 bg-blue-500/5" : "hover:bg-muted"}`}>
                      <span className="flex items-center gap-2 font-medium">
                        <input type="radio" name={`link-${i}`} className="accent-current" checked={l.link === k.value} onChange={() => set((x) => void (x.link = k.value))} />
                        {t(k.title)}
                      </span>
                      <code className="text-muted-foreground text-xs">{k.example}</code>
                    </label>
                  ))}
                </div>
                {(l.link === "cdn" || l.link === "custom") && (
                  <label className={label}>
                    {l.link === "cdn" ? t("configure.cdnUrl") : t("configure.uriPrefix")}
                    <input className={`${inputClass} h-9 font-mono`} placeholder={l.link === "cdn" ? "https://cdn.example.com" : "media://"} value={l.base} onChange={(e) => set((x) => void (x.base = e.target.value))} />
                  </label>
                )}
                <p className="text-muted-foreground text-xs">{tx("configure.willInsert", { link: <code>{exampleLink(l, "photo.jpg")}</code> })}</p>
              </div>
            )}
            {l.source !== "url" && <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>
                {t("configure.maxSize")}
                <input className={`${inputClass} h-9`} type="number" min={0} placeholder={t("configure.noLimit")} value={l.maxSizeMb || ""} onChange={(e) => set((x) => void (x.maxSizeMb = Number(e.target.value) || 0))} />
              </label>
              <label className={label}>
                {t("configure.allowedTypes")}
                <input className={`${inputClass} h-9`} placeholder={t("configure.typesPh")} defaultValue={l.types.join(", ")} onBlur={(e) => set((x) => void (x.types = e.target.value.split(",").map((s) => s.trim().replace(/^\./, "").toLowerCase()).filter(Boolean)))} />
              </label>
            </div>}
          </section>
        );
      })}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button("outline")} onClick={addRepo}><FolderGit2 /> {t("configure.addRepoLib")}</button>
        <button type="button" className={button("outline")} onClick={addUrl}><Link2 /> {t("configure.addUrlLib")}</button>
        {data.integrations.map((i) => (
          <button key={i.key} type="button" className={button("outline")} onClick={() => addBucket(i.key)}>
            <Cloud /> {t("configure.addBucket", { name: i.name })}
          </button>
        ))}
        {!data.integrations.length && (
          <a href="?settings=integrations" className="text-muted-foreground text-sm underline">{t("configure.connectStorage")}</a>
        )}
      </div>
    </>
  );
}

const exampleLink = (l: Library, file: string) => {
  if (l.source !== "repo" || l.link === "cdn" || l.link === "custom") return `${(l.base || (l.link === "custom" ? "media:/" : "https://cdn.example.com")).replace(/\/$/, "")}/${file}`;
  if (l.link === "relative" || !l.path.startsWith("public")) return `../../${l.path.replace(/^src\//, "")}/${file}`;
  return `${l.path.slice("public".length)}/${file}`;
};

function PublishingSection({ draft, update }: SectionProps) {
  const p = draft.settings.publishing;
  const steps = p.mode === "review" ? (["idea", "draft", "review", "live"] as const) : (["idea", "draft", "live"] as const);
  return (
    <>
      <Intro>{t("configure.pubIntro")}</Intro>
      <div className="bg-muted/40 flex flex-wrap items-center justify-center gap-2 rounded-xl border p-4 text-sm">
        {steps.map((s, i) => (
          <span key={s} className="flex items-center gap-2">
            {i > 0 && <ArrowRight className="text-muted-foreground size-4" />}
            <span className={`rounded-lg border px-3 py-1.5 ${s === "review" ? "border-amber-500/40 bg-amber-500/10" : s === "live" ? "border-emerald-500/40 bg-emerald-500/10" : "bg-background"}`}>{t(`configure.step.${s}`)}</span>
          </span>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <span className={sectionLabel}>{t("configure.sec.publishing.sub")}</span>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            { mode: "review" as const, title: t("configure.reviewMode"), text: t("configure.reviewModeHint") },
            { mode: "direct" as const, title: t("configure.directMode"), text: t("configure.directModeHint") },
          ].map((m) => (
            <label key={m.mode} className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-sm ${p.mode === m.mode ? "border-blue-500 bg-blue-500/5" : "hover:bg-muted"}`}>
              <span className="flex items-center gap-2 font-medium">
                <input type="radio" name="publish-mode" className="accent-current" checked={p.mode === m.mode} onChange={() => update((d) => void (d.settings.publishing.mode = m.mode))} />
                {m.title}
              </span>
              <span className={hint}>{m.text}</span>
            </label>
          ))}
        </div>
      </div>
      {p.mode === "review" && (
        <label className="flex items-start gap-3 rounded-xl border p-4 text-sm">
          <span className="flex flex-1 flex-col gap-0.5">
            <span className="font-medium">{t("configure.requireApproval")}</span>
            <span className={hint}>{t("configure.requireApprovalHint")}</span>
          </span>
          <input type="checkbox" role="switch" className="mt-0.5 size-4 accent-current" checked={p.requireApproval} onChange={(e) => update((d) => void (d.settings.publishing.requireApproval = e.target.checked))} />
        </label>
      )}
      {p.mode === "review" && (
        <div className="flex flex-col gap-2">
          <span className={sectionLabel}>{t("configure.advanced")}</span>
          <label className={`${card} ${label}`}>
            {t("configure.previews")}
            <input className={`${inputClass} h-9 font-mono`} placeholder={t("configure.previewPh")} value={p.preview ?? ""} onChange={(e) => update((d) => void (d.settings.publishing.preview = e.target.value))} />
            <span className={hint}>{tx("configure.previewHint", { branch: <code>{"{branch}"}</code>, number: <code>{"{number}"}</code> })}</span>
          </label>
        </div>
      )}
    </>
  );
}
