import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
  Plus,
  Rocket,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { button, inputClass, sectionLabel } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";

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
  { id: "site", title: "Your site", subtitle: "Address and sitemap", icon: Globe, color: "text-orange-500", logo: "/icons/astro.ico" },
  { id: "content", title: "Content", subtitle: "Collections and fields", icon: FileStack, color: "text-sky-500" },
  { id: "data", title: "Site data", subtitle: "Navigation, footers…", icon: Database, color: "text-amber-500" },
  { id: "languages", title: "Languages", subtitle: "Locales and routing", icon: Languages, color: "text-violet-500" },
  { id: "media", title: "Media", subtitle: "Where uploads go", icon: ImageIcon, color: "text-pink-500" },
  { id: "publishing", title: "Publishing", subtitle: "How changes go live", icon: Rocket, color: "text-emerald-500" },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

const TYPES: { value: FieldType; label: string }[] = [
  { value: "string", label: "Text" },
  { value: "text", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "Yes / no" },
  { value: "date", label: "Date" },
  { value: "image", label: "Image" },
  { value: "select", label: "Choice" },
  { value: "reference", label: "Reference" },
  { value: "list", label: "List" },
  { value: "object", label: "Group" },
];
const EXTENSIONS = [
  { value: "md", label: ".md  Markdown" },
  { value: "mdx", label: ".mdx  MDX" },
  { value: "mdoc", label: ".mdoc  Markdoc" },
  { value: "json", label: ".json  JSON" },
  { value: "yaml", label: ".yaml  YAML" },
  { value: "toml", label: ".toml  TOML" },
];
const LINKS = [
  { value: "cdn", title: "Full CDN URL", example: "https://cdn.example.com/photo.jpg" },
  { value: "site", title: "Site path", example: "/photo.jpg" },
  { value: "relative", title: "Folder-relative path", example: "../../assets/photo.jpg" },
  { value: "custom", title: "Custom media URI", example: "media://photo.jpg" },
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
    if (bad) return setError(`Check "${bad.name || "untitled"}": names start with a letter, and every field needs a name.`);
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
        <div className="flex h-14 shrink-0 items-center border-b px-4 font-semibold">Configure site</div>
        <nav className="flex gap-1 overflow-x-auto p-2 md:flex-col" aria-label="Configuration sections">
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
                  {s.title}
                </span>
                <span className="text-muted-foreground hidden truncate text-xs md:block">{s.subtitle}</span>
              </span>
              {done[s.id] && <Check className="size-4 shrink-0 text-emerald-500" aria-label="Done" />}
            </button>
          ))}
        </nav>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-6">
          <h2 className="text-lg font-semibold">{SECTIONS.find((s) => s.id === section)!.title}</h2>
          {dirty && <span className="text-muted-foreground text-xs">Unsaved changes</span>}
          <button type="button" className={`${button("ghost")} ml-auto`} onClick={close}>Cancel</button>
          <button type="button" className={button("primary")} onClick={save} disabled={!dirty || saving}>
            {saving && <Loader2 className="animate-spin" />} Save
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {error && <p role="alert" className="border-destructive/40 bg-destructive/5 text-destructive mb-4 rounded-lg border px-3 py-2 text-sm">{error}</p>}
          {stored && (
            <div className="mb-4 flex items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm">
              <span>You have unsaved edits from last time.</span>
              <button type="button" className={`${button("ghost", "sm")} ml-auto`} onClick={() => (setStored(null), localStorage.removeItem(storeKey))}>Discard</button>
              <button type="button" className={button("outline", "sm")} onClick={() => (setDraft({ ...stored, localize: stored.localize ?? [] }), setStored(null))}>Restore edits</button>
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
          {" "}Saved to <code className="text-foreground">{file}</code>.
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
    if (!j.data.sitemap) return setNote("Could not find a sitemap.");
    update((d) => void (d.settings.sitemap = j.data.sitemap));
  };
  return (
    <>
      <TemplateUpdateBanner api={api} />
      <Intro>Where the site lives. The address is Astro's <code>site</code> option, used for canonical URLs and the sitemap.</Intro>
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
        Website URL
        <span className="flex gap-2">
          <input className={`${inputClass} h-9`} type="url" placeholder="https://example.com" value={draft.site ?? ""} onChange={(e) => update((d) => void (d.site = e.target.value || null))} />
          {draft.site && (
            <a href={draft.site} target="_blank" rel="noreferrer" className={button("outline", "icon")} aria-label="Open website" title="Open website">
              <ExternalLink />
            </a>
          )}
        </span>
      </label>
      <label className={label}>
        Sitemap
        <span className="flex gap-2">
          <input className={`${inputClass} h-9`} type="url" placeholder="https://example.com/sitemap-index.xml" value={draft.settings.sitemap ?? ""} onChange={(e) => update((d) => void (d.settings.sitemap = e.target.value || null))} />
          <button type="button" className={button("outline")} onClick={discover} disabled={!draft.site || finding}>
            {finding ? <Loader2 className="animate-spin" /> : <Search />} Discover sitemap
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
          <strong>The template changed, but not in files you left untouched.</strong> {kept.length} file{kept.length === 1 ? "" : "s"} you edited {kept.length === 1 ? "stays" : "stay"} as {kept.length === 1 ? "it is" : "they are"}; compare with the template to bring the change in by hand:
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
          Dismiss
        </button>
      </div>
    );
  return (
    <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
      {state.pr ? (
        <p>
          Template update pull request opened:{" "}
          <a className="underline" href={state.pr.url} target="_blank" rel="noopener">
            #{state.pr.number}
          </a>
          . Review and merge it on GitHub.
        </p>
      ) : (
        <>
          <p className="max-w-2xl">
            <strong>Template update available.</strong> {changed} file{changed === 1 ? "" : "s"} from the {info.template} template
            {kept.length ? `; ${kept.length} you edited ${kept.length === 1 ? "stays" : "stay"} as ${kept.length === 1 ? "it is" : "they are"}` : ""}. Content and media are not touched.
          </p>
          <div className="flex items-center gap-2">
            {state.error && <span role="alert" className="text-destructive text-xs">{state.error}</span>}
            <button type="button" className={button("primary", "sm")} disabled={state.busy} onClick={open}>
              {state.busy ? "Opening…" : "Open pull request"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const extOf = (pattern: string) => pattern.match(/\*\.([a-z]+)$/)?.[1] ?? null;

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
        <Intro file={data.contentPath}>Collections are folders of entries, loaded with Astro's <code>glob()</code> loader. The fields become the collection's schema.</Intro>
      ) : (
        <Intro file={data.contentPath}>Navigation, footers, settings… one JSON, YAML, or TOML file each, loaded with Astro's <code>file()</code> loader.</Intro>
      )}
      {kind === "glob" && list.length > 0 && (
        <div className="bg-muted/40 flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border px-4 py-3 text-sm">
          <span><span className="font-semibold tabular-nums">{list.length}</span> collections</span>
          <span><span className="font-semibold tabular-nums">{total}</span> entries</span>
          <span className="text-muted-foreground">{list.reduce((n, [c]) => n + c.fields.length, 0)} fields</span>
        </div>
      )}
      {!list.length && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center">
          {kind === "glob" ? <FileStack className="text-muted-foreground size-6" /> : <Database className="text-muted-foreground size-6" />}
          <p className="font-medium">{kind === "glob" ? "No collections yet" : "No site data yet"}</p>
          <p className="text-muted-foreground text-sm">{kind === "glob" ? "Add a collection for posts, pages or anything with many entries." : "Keep menus, footers and site settings in a data file editors can change."}</p>
        </div>
      )}
      {list.map(([c, i]) => (
        <CollectionCard key={i} data={data} draft={draft} c={c} isNew={!data.collections.some((x) => x.name === c.name && x.kind === c.kind) || false} set={(fn) => update((d) => fn(d.collections[i]))} remove={() => update((d) => void d.collections.splice(i, 1))} setLabels={(l) => update((d) => void (d.settings.labels[c.name] = l))} trackSchemas={() => update((d) => void (d.astroSchemas = true))} />
      ))}
      <button type="button" className={`${button("outline")} self-start`} onClick={add}>
        <Plus /> {kind === "glob" ? "Add collection" : "Add site data"}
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
        {c.entries != null && <span className="text-muted-foreground ml-auto text-xs tabular-nums">{c.entries} entries</span>}
        <ChevronDown className={`text-muted-foreground size-4 shrink-0 transition-transform ${c.entries == null ? "ml-auto" : ""} ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="flex flex-col gap-4 border-t p-4">
          {ro && (
            <div className="bg-muted text-muted-foreground flex flex-col gap-2 rounded-lg px-3 py-2 text-xs">
              <p>Read-only here: {c.reason} Edit <code>{data.contentPath}</code> in the code instead.</p>
              {c.exact ? (
                <p>The fields below come from Astro's own schema file, so entries are edited with the exact fields.</p>
              ) : (
                c.kind !== "other" &&
                !data.astroSchemas && (
                  <p className="flex flex-wrap items-center gap-2">
                    {draft.astroSchemas ? (
                      <>Saving lets git keep <code>.astro/collections/</code>. Then run <code>astro sync</code> (or <code>astro dev</code>) and commit that folder.</>
                    ) : (
                      <>
                        Fields are guessed from the code. Astro can write the exact schema for Gitupcms to read.
                        <button type="button" className={button("outline", "sm")} onClick={trackSchemas}>
                          Use Astro's schema files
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
              Name
              <input className={`${inputClass} h-9 font-mono`} value={c.name} disabled={!isNew} onChange={(e) => set((x) => void (x.name = e.target.value))} />
              <span className={hint}>{c.kind === "file" ? "Used in the address and the config file name." : "The key in getCollection(); can't change once used."}</span>
            </label>
            <label className={label}>
              Display label
              <input className={`${inputClass} h-9`} placeholder={c.name} value={labels.label ?? ""} onChange={(e) => setLabels({ ...labels, label: e.target.value })} />
            </label>
            <label className={`${label} sm:col-span-2`}>
              Description
              <input className={`${inputClass} h-9`} value={labels.description ?? ""} onChange={(e) => setLabels({ ...labels, description: e.target.value })} />
            </label>
          </div>
          {c.kind === "glob" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className={label}>
                Collection type
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { flat: true, title: "Flat", text: "All files in one folder" },
                    { flat: false, title: "Grouped", text: "Files in subfolders too" },
                  ].map((t) => (
                    <button key={t.title} type="button" disabled={ro || !simple} onClick={() => set((x) => void (x.pattern = `${t.flat ? "" : "**/"}*.${ext ?? "md"}`))} className={`rounded-lg border p-2 text-left text-sm disabled:opacity-60 ${simple && grouped !== t.flat ? "border-blue-500 bg-blue-500/5" : "hover:bg-muted"}`}>
                      <span className="block font-medium">{t.title}</span>
                      <span className={hint}>{t.text}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className={label}>
                Git path
                <input className={`${inputClass} h-9 font-mono`} value={c.base ?? ""} disabled={ro} onChange={(e) => set((x) => void (x.base = e.target.value.replace(/^\.?\//, "")))} />
                <span className={hint}>The folder holding the entries.</span>
              </label>
              <div className={label}>
                File extension
                <Select value={ext ?? ""} disabled={ro || !simple} onChange={(v) => set((x) => void (x.pattern = `${grouped ? "**/" : ""}*.${v}`))} options={simple ? EXTENSIONS : [{ value: "", label: "Several (see pattern)" }]} />
              </div>
              <label className={label}>
                Filename pattern
                <input className={`${inputClass} h-9 font-mono`} value={pattern} disabled={ro} onChange={(e) => set((x) => void (x.pattern = e.target.value))} />
                <span className={hint}>
                  e.g. <code>{c.base}/{grouped ? "2025/" : ""}my-post.{ext ?? "md"}</code>
                </span>
              </label>
            </div>
          )}
          {c.kind === "file" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={`${label} sm:col-span-2`}>
                Data file
                <input className={`${inputClass} h-9 font-mono`} list="configure-data-files" placeholder="Choose a file" value={c.file ?? ""} disabled={ro} onChange={(e) => set((x) => void (x.file = e.target.value))} />
                <datalist id="configure-data-files">{data.files.map((f) => <option key={f} value={f} />)}</datalist>
                <span className={hint}>A new file is created when you save.</span>
              </label>
              <label className={label}>
                Part of the file
                <input className={`${inputClass} h-9 font-mono`} placeholder="The whole file" value={c.part ?? ""} disabled={ro || (!c.file?.endsWith(".json") && !c.part)} onChange={(e) => set((x) => void (x.part = e.target.value || undefined))} />
                <span className={hint}>A top-level key, like <code>nav</code> (JSON). For YAML or TOML, give the list its own file.</span>
              </label>
              <label className={label}>
                Shape
                <Select
                  value={c.single ? "single" : "list"}
                  disabled={ro}
                  onChange={(v) => set((x) => void (x.single = v === "single" ? (x.file?.endsWith(".json") ? x.name : fileId(x.file ?? "")) : undefined))}
                  options={[{ value: "list", label: "A list of entries (each with an id)" }, { value: "single", label: "One settings object" }]}
                />
                {c.single && !c.part && <span className={hint}>Entry id: <code>{c.single}</code></span>}
              </label>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className={sectionLabel}>{c.kind === "file" ? "Fields" : "Frontmatter schema"}</span>
              {!ro && c.detected.length > 0 && (
                <button type="button" className={`${button("ghost", "sm")} ml-auto`} onClick={() => set((x) => void x.fields.push(...clone(c.detected.filter((f) => !x.fields.some((y) => y.name === f.name)))))}>
                  <Sparkles /> Auto-detect
                </button>
              )}
            </div>
            {!c.fields.length && <p className="text-muted-foreground text-xs">No schema: Astro keeps every field as it is.</p>}
            <FieldsEditor fields={c.fields} collections={others} readOnly={ro} onChange={(fields) => set((x) => void (x.fields = fields))} />
          </div>
          {!ro && (
            <button type="button" className={`${button("destructive", "sm")} self-end`} onClick={() => confirm(`Remove "${c.name}" from the content config? Its files stay in the repository.`) && remove()}>
              <Trash2 /> Remove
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
              <input className={`${inputClass} h-8 flex-1 font-mono`} aria-label="Field name" placeholder="field_name" value={f.name} disabled={readOnly} onChange={(e) => onChange(fields.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <Select className="w-36" size="sm" aria-label="Field type" value={f.type} disabled={readOnly} onChange={(v) => edit(i, { type: v as FieldType, ...(v === "list" ? { of: f.of ?? { name: "item", type: "string" } } : {}) })} options={TYPES} />
              <label className="flex shrink-0 items-center gap-1.5 text-xs">
                <input type="checkbox" className="size-4 accent-current" checked={!!f.required} disabled={readOnly} onChange={(e) => edit(i, { required: e.target.checked })} />
                Required
              </label>
              <button type="button" className={button("ghost", "icon")} onClick={() => setOpen(open === i ? null : i)} aria-label="Field details" aria-expanded={open === i}>
                <ChevronDown className={open === i ? "rotate-180" : ""} />
              </button>
              {!readOnly && (
                <button type="button" className={button("ghost", "icon")} onClick={() => onChange(fields.filter((_, j) => j !== i))} aria-label={`Delete ${f.name}`}>
                  <Trash2 />
                </button>
              )}
            </div>
            {open === i && (
              <div className="bg-muted/30 flex flex-col gap-3 border-t p-3 text-sm">
                {f.expr && <p className={hint}>Defined in code as <code>{f.expr}</code>; kept as is until you change this field.</p>}
                {f.type === "select" && (
                  <label className={label}>
                    Choices
                    <input className={`${inputClass} h-8`} placeholder="news, guide" value={(f.options ?? []).join(", ")} disabled={readOnly} onChange={(e) => edit(i, { options: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
                  </label>
                )}
                {f.type === "reference" && (
                  <label className={label}>
                    Collection
                    <Select value={f.collection ?? ""} disabled={readOnly} onChange={(v) => edit(i, { collection: v })} options={[{ value: "", label: "Pick a collection" }, ...collections.map((c) => ({ value: c, label: c }))]} />
                  </label>
                )}
                {f.type === "list" && (
                  <label className={label}>
                    Each item is
                    <Select value={f.of?.type ?? "string"} disabled={readOnly} onChange={(v) => edit(i, { of: { name: "item", type: v as FieldType, fields: v === "object" ? (f.of?.fields ?? []) : undefined } })} options={TYPES.filter((t) => t.value !== "list")} />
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
                {!["select", "reference", "list", "object"].includes(f.type) && !f.expr && <p className={hint}>No options for this type.</p>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <button type="button" className={`${button("outline", "sm")} self-start`} onClick={() => (onChange([...fields, { name: "", type: "string", required: false }]), setOpen(fields.length))}>
          <Plus /> Add field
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
      return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  return (
    <>
      <Intro>Astro's <code>i18n</code> routing: which languages the site has and how their URLs look.</Intro>
      {i18n && (
        <div className="bg-muted/40 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm">
          <span className="bg-background rounded-md border px-2 py-0.5 font-mono text-xs uppercase">{i18n.defaultLocale}</span>
          <span className="font-medium">{name(i18n.defaultLocale)}</span>
          <span className="text-muted-foreground">default</span>
          <span className="text-muted-foreground ml-auto font-mono text-xs">{i18n.prefixDefaultLocale ? `/${i18n.defaultLocale}/hello` : "/hello"}</span>
        </div>
      )}
      <label className="flex items-start gap-3 rounded-xl border p-4 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-current" checked={!!i18n} onChange={(e) => update((d) => void (d.i18n = e.target.checked ? clone(data.detectedI18n ?? { locales: ["en"], defaultLocale: "en", prefixDefaultLocale: false }) : null))} />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">Manage content by locale</span>
          <span className={hint}>Turns on Astro's i18n routing.</span>
          {!i18n && data.detectedI18n && <span className={hint}>Found locale folders: turning this on adds {data.detectedI18n.locales.join(", ")}. Check the default locale.</span>}
        </span>
      </label>
      {i18n && (
        <div className={card}>
          <div className={label}>
            Locales
            <div className="flex flex-wrap items-center gap-1.5">
              {i18n.locales.map((l) => (
                <span key={l} className="bg-muted inline-flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-xs">
                  {l} <span className="text-muted-foreground">{name(l)}</span>
                  {l !== i18n.defaultLocale && (
                    <button type="button" className="hover:bg-background rounded-full p-0.5" aria-label={`Remove ${l}`} onClick={() => update((d) => void (d.i18n!.locales = d.i18n!.locales.filter((x) => x !== l)))}>
                      <X className="size-3" />
                    </button>
                  )}
                </span>
              ))}
              <input className={`${inputClass} h-7 w-28 text-xs`} placeholder="Add, e.g. tr" value={locale} onChange={(e) => setLocale(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addLocale())} onBlur={addLocale} />
            </div>
          </div>
          <label className={label}>
            Default locale
            <Select value={i18n.defaultLocale} onChange={(v) => update((d) => void (d.i18n!.defaultLocale = v))} options={i18n.locales.map((l) => ({ value: l, label: `${l} — ${name(l)}` }))} />
          </label>
          {!i18n.manual && i18n.locales.length > 1 && (data.i18nKit.installed ? (
            <p className={hint}>
              The language switcher and hreflang tags are installed (<code>src/components/i18n/</code>). They follow these settings.
            </p>
          ) : data.i18nKit.supported ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-current" checked={!!draft.i18nKit} onChange={(e) => update((d) => void (d.i18nKit = e.target.checked))} />
              <span className="flex flex-col gap-0.5">
                Add a language switcher and hreflang tags
                <span className={hint}>
                  Adds <code>&lt;Hreflang /&gt;</code> to your layouts and <code>LanguageSwitcher.astro</code> to <code>src/components/i18n/</code>. Pages not yet translated redirect to the default locale. Put{" "}
                  <code>&lt;LanguageSwitcher /&gt;</code> in your header, or ask the AI Editor to.
                </span>
              </span>
            </label>
          ) : (
            <p className={hint}>The language switcher needs Astro 5.7 or newer.</p>
          ))}
          {i18n.manual ? (
            <p className={hint}>Routing is <code>"manual"</code>: the site's own middleware decides the URLs.</p>
          ) : (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-current" checked={i18n.prefixDefaultLocale} onChange={(e) => update((d) => void (d.i18n!.prefixDefaultLocale = e.target.checked))} />
              Include the default locale in the path
            </label>
          )}
        </div>
      )}
      {i18n && (
        <div className="flex flex-col gap-2">
          <span className={sectionLabel}>Collection paths</span>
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
                    <span className="ml-auto rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-600 dark:text-emerald-400">Locale-aware</span>
                  ) : c.editable ? (
                    <button type="button" className={`${button(moving ? "ghost" : "outline", "sm")} ml-auto`} onClick={toggle}>{moving ? "Undo" : "Enable"}</button>
                  ) : (
                    <span className="text-muted-foreground ml-auto text-xs" title={`Put entries in ${c.base}/<locale>/ folders to translate them.`}>One language</span>
                  )}
                </div>
                {moving && (
                  <p className={hint}>
                    On save, {c.entries ?? "its"} entries move to <code>{c.base}/{i18n.defaultLocale}/</code>. Their ids change (<code>post</code> → <code>{i18n.defaultLocale}/post</code>), so check links and references to them.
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
      <Intro>Media libraries: where uploads are stored and how entries link to them. Stored in Gitupcms, not in the repository.</Intro>
      {def && (
        <div className="bg-muted/40 flex flex-col gap-3 rounded-xl border p-4 text-sm">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span className="bg-background rounded-lg border px-3 py-1.5">upload</span>
            <ArrowRight className="text-muted-foreground size-4" />
            <span className="bg-background flex items-center gap-1.5 rounded-lg border px-3 py-1.5">{def.source === "repo" ? <FolderGit2 className="size-4" /> : def.source === "url" ? <Link2 className="size-4" /> : <Cloud className="size-4" />}{def.source === "repo" ? "Your repository" : def.name}</span>
            <ArrowRight className="text-muted-foreground size-4" />
            <span className="bg-background flex items-center gap-1.5 rounded-lg border px-3 py-1.5"><ImageIcon className="size-4" /> image</span>
          </div>
          <p className="text-muted-foreground text-center text-xs">
            {def.source === "url" ? (
              <>Editors paste a link such as <code>{sample}</code>; nothing is uploaded.</>
            ) : (
              <>
            Uploading <code>photo.jpg</code> saves <code>{def.source === "repo" ? `${def.path}/photo.jpg` : `${def.bucket || "bucket"}/${def.path ? `${def.path}/` : ""}photo.jpg`}</code> → entries link to <code>{sample}</code>
              </>
            )}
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
              {isDefault ? <span className="bg-muted rounded-full px-2 py-0.5 text-xs">Default</span> : <button type="button" className={button("ghost", "sm")} onClick={() => update((d) => void (d.settings.defaultLibrary = l.key))}>Make default</button>}
              <button type="button" className={`${button("ghost", "icon")} ml-auto`} aria-label={`Remove ${l.name}`} onClick={() => update((d) => { d.settings.libraries.splice(i, 1); if (d.settings.defaultLibrary === l.key) d.settings.defaultLibrary = d.settings.libraries[0]?.key ?? null; })}>
                <Trash2 />
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className={label}>Name<input className={`${inputClass} h-9`} value={l.name} onChange={(e) => set((x) => void (x.name = e.target.value))} /></label>
              <label className={label}>Key<input className={`${inputClass} h-9 font-mono`} value={l.key} onChange={(e) => set((x) => void (x.key = e.target.value.toLowerCase()))} /></label>
              {l.source === "url" ? (
                <label className={label}>
                  Allowed URL prefix
                  <input className={`${inputClass} h-9 font-mono`} placeholder="Any, or https://images.example.com/" value={l.base} onChange={(e) => set((x) => void (x.base = e.target.value))} />
                </label>
              ) : l.source === "repo" ? (
                <label className={label}>
                  Storage path
                  <input className={`${inputClass} h-9 font-mono`} list="configure-folders" value={l.path} onChange={(e) => set((x) => void (x.path = e.target.value.replace(/^\/+|\/+$/g, "")))} />
                  <datalist id="configure-folders">{data.folders.map((f) => <option key={f} value={f} />)}</datalist>
                </label>
              ) : (
                <label className={label}>
                  Storage
                  <Select value={(l.source as { integration: string }).integration} onChange={(v) => set((x) => void (x.source = { integration: v }))} options={data.integrations.map((x) => ({ value: x.key, label: `${x.name} (${x.provider.toUpperCase()})` }))} />
                </label>
              )}
              {typeof l.source === "object" && (
                <>
                  <label className={label}>Bucket<input className={`${inputClass} h-9 font-mono`} value={l.bucket ?? ""} onChange={(e) => set((x) => void (x.bucket = e.target.value))} /></label>
                  <label className={label}>Folder in bucket<input className={`${inputClass} h-9 font-mono`} placeholder="(top level)" value={l.path} onChange={(e) => set((x) => void (x.path = e.target.value.replace(/^\/+|\/+$/g, "")))} /></label>
                  <label className={label}>Public URL<input className={`${inputClass} h-9`} placeholder="https://cdn.example.com" value={l.base} onChange={(e) => set((x) => void (x.base = e.target.value))} /></label>
                </>
              )}
            </div>
            {l.source === "repo" && (
              <div className="flex flex-col gap-2">
                <span className={sectionLabel}>How links should look</span>
                <div className="grid gap-2 sm:grid-cols-2">
                  {LINKS.map((k) => (
                    <label key={k.value} className={`flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 text-sm ${l.link === k.value ? "border-blue-500 bg-blue-500/5" : "hover:bg-muted"}`}>
                      <span className="flex items-center gap-2 font-medium">
                        <input type="radio" name={`link-${i}`} className="accent-current" checked={l.link === k.value} onChange={() => set((x) => void (x.link = k.value))} />
                        {k.title}
                      </span>
                      <code className="text-muted-foreground text-xs">{k.example}</code>
                    </label>
                  ))}
                </div>
                {(l.link === "cdn" || l.link === "custom") && (
                  <label className={label}>
                    {l.link === "cdn" ? "CDN URL" : "Media URI prefix"}
                    <input className={`${inputClass} h-9 font-mono`} placeholder={l.link === "cdn" ? "https://cdn.example.com" : "media://"} value={l.base} onChange={(e) => set((x) => void (x.base = e.target.value))} />
                  </label>
                )}
                <p className="text-muted-foreground text-xs">Gitupcms will insert <code>{exampleLink(l, "photo.jpg")}</code></p>
              </div>
            )}
            {l.source !== "url" && <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>
                Max file size (MB)
                <input className={`${inputClass} h-9`} type="number" min={0} placeholder="No limit" value={l.maxSizeMb || ""} onChange={(e) => set((x) => void (x.maxSizeMb = Number(e.target.value) || 0))} />
              </label>
              <label className={label}>
                Allowed file types
                <input className={`${inputClass} h-9`} placeholder="Any, or jpg, png, webp" defaultValue={l.types.join(", ")} onBlur={(e) => set((x) => void (x.types = e.target.value.split(",").map((s) => s.trim().replace(/^\./, "").toLowerCase()).filter(Boolean)))} />
              </label>
            </div>}
          </section>
        );
      })}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button("outline")} onClick={addRepo}><FolderGit2 /> Add Git repository library</button>
        <button type="button" className={button("outline")} onClick={addUrl}><Link2 /> Add external URL library</button>
        {data.integrations.map((i) => (
          <button key={i.key} type="button" className={button("outline")} onClick={() => addBucket(i.key)}>
            <Cloud /> Add {i.name}
          </button>
        ))}
        {!data.integrations.length && (
          <a href="?settings=integrations" className="text-muted-foreground text-sm underline">Connect Cloudflare R2 or AWS S3 in workspace settings</a>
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
  const steps = p.mode === "review" ? ["Idea", "Draft", "Review", "Live"] : ["Idea", "Draft", "Live"];
  return (
    <>
      <Intro>What happens when an editor saves.</Intro>
      <div className="bg-muted/40 flex flex-wrap items-center justify-center gap-2 rounded-xl border p-4 text-sm">
        {steps.map((s, i) => (
          <span key={s} className="flex items-center gap-2">
            {i > 0 && <ArrowRight className="text-muted-foreground size-4" />}
            <span className={`rounded-lg border px-3 py-1.5 ${s === "Review" ? "border-amber-500/40 bg-amber-500/10" : s === "Live" ? "border-emerald-500/40 bg-emerald-500/10" : "bg-background"}`}>{s}</span>
          </span>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <span className={sectionLabel}>How changes go live</span>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            { mode: "review" as const, title: "Review before publishing", text: "Saves go to a review branch with a pull request. Publishing merges it." },
            { mode: "direct" as const, title: "Publish right away", text: "Every save is committed to the site branch." },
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
            <span className="font-medium">Require approval before publishing</span>
            <span className={hint}>Someone with the Reviewer, Admin, or Owner role approves the latest version first. Owners and admins can still publish anyway.</span>
          </span>
          <input type="checkbox" role="switch" className="mt-0.5 size-4 accent-current" checked={p.requireApproval} onChange={(e) => update((d) => void (d.settings.publishing.requireApproval = e.target.checked))} />
        </label>
      )}
      {p.mode === "review" && (
        <div className="flex flex-col gap-2">
          <span className={sectionLabel}>Advanced</span>
          <label className={`${card} ${label}`}>
            Preview deployments
            <input className={`${inputClass} h-9 font-mono`} placeholder="Detect from GitHub, or https://{branch}.my-site.pages.dev" value={p.preview ?? ""} onChange={(e) => update((d) => void (d.settings.publishing.preview = e.target.value))} />
            <span className={hint}>
              Each review links to its preview. Left empty, Gitupcms uses the URL your host (Vercel, Netlify, Cloudflare Pages) reports to GitHub. A template can use <code>{"{branch}"}</code> (the branch as hosts shorten it) and <code>{"{number}"}</code> (the pull request).
            </span>
          </label>
        </div>
      )}
    </>
  );
}
