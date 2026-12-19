import { useState } from "react";
import { CircleCheck, CircleDashed, Clock, ExternalLink, Eye, FilePlus, FileText, PencilLine, Plus, User, WandSparkles, X } from "lucide-react";
import { ListBody, ListCount, ListDetail, ListHeader, ListPager, ListRow, ListSearch, ListTabs, paginate } from "@/components/app/ListDetail";
import { SitePreview } from "@/components/app/SitePreview";
import { button, inputClass, sectionLabel } from "@/components/ui/island";
import { timeAgo } from "@/lib/time";
import { t } from "@/lib/i18n-react";

type Page = {
  path: string;
  url: string;
  kind: string;
  dynamic: boolean;
  /** "FR" for a page in a language folder, "All languages" for one with a language parameter. */
  language: string | null;
  collection: { name: string; label: string } | null;
  title: string;
  draft: boolean;
  author: string;
  modified: string;
};

type Props = {
  pages: Page[];
  base: string;
  siteUrl: string | null;
  api: string;
  /** Pages can be shown through the preview proxy (a preview URL, or astro dev run here). */
  preview: boolean;
  canEdit: boolean;
  /** New Markdown page, when the site has Markdown pages. */
  newHref: string | null;
  /** Setup pull request API, when page settings aren't set up yet. */
  setupApi: string | null;
  githubBlob: string;
};

const lang = () => document.documentElement.lang || "en";
const badge = "inline-flex h-5 items-center rounded-md border px-1.5 text-[11px] font-medium";

/** Pages screen: every src/pages file in the shared list + detail layout (as Media). */
/** encodeURIComponent, keeping / [ ] readable (all valid in a query). */
export const queryValue = (s: string) => encodeURIComponent(s).replace(/%2F/g, "/").replace(/%5B/g, "[").replace(/%5D/g, "]");

export default function PagesBrowser({ pages, base, siteUrl, api, preview, canEdit, newHref, setupApi, githubBlob }: Props) {
  const params = new URLSearchParams(location.search);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<string | null>(params.get("page") ?? pages[0]?.path ?? null);
  const [creating, setCreating] = useState(false);

  const filter = <T,>(set: (v: T) => void) => (v: T) => (set(v), setPage(1));
  const found = pages.filter((p) => !query.trim() || `${p.title} ${p.url} ${p.path}`.toLowerCase().includes(query.trim().toLowerCase()));
  const shown = found.filter((p) => status === "all" || (status === "draft") === p.draft);
  const { pageCount, current: currentPage, visible } = paginate(shown, page, pageSize);
  const current = pages.find((p) => p.path === selected) ?? null;
  const live = current && siteUrl && !current.dynamic ? new URL(current.url, siteUrl).href : null;

  const select = (path: string | null) => {
    setSelected(path);
    const url = new URL(location.href);
    url.searchParams.delete("page");
    // "/" and [] are valid in a query: keep file paths readable (?page=src/pages/404.astro).
    if (path) url.search = `${url.search ? `${url.search}&` : "?"}page=${queryValue(path)}`;
    history.replaceState(null, "", url);
  };

  const editHref = (p: Page) => (p.dynamic && p.collection ? `${base}/collection/${p.collection.name}` : `${base}/pages/edit?file=${queryValue(p.path)}`);

  return (
    <ListDetail
      list={
        <>
          <ListHeader
            title={t("nav.pages")}
            subtitle={t(pages.length === 1 ? "pages.countOne" : "pages.countMany", { n: pages.length })}
            actions={
              <div className="flex items-center gap-1.5">
                {canEdit && (
                  <button type="button" className={`${button("outline", "icon")} rounded-full shadow-xs`} aria-label={t("pages.new")} title={t("pages.new")} onClick={() => setCreating(true)}>
                    <FilePlus />
                  </button>
                )}
                {newHref && (
                  <a className={`${button("outline", "icon")} rounded-full shadow-xs`} href={newHref} aria-label={t("pages.newMarkdown")} title={t("pages.newMarkdown")}>
                    <Plus />
                  </a>
                )}
              </div>
            }
          />
          <ListSearch label={t("seo.searchPages")} value={query} onChange={filter(setQuery)} />
          <ListTabs
            tabs={[
              { id: "all", label: `${t("media.all")} (${found.length})` },
              { id: "published", label: `${t("collection.published")} (${found.filter((p) => !p.draft).length})` },
              { id: "draft", label: `${t("collection.drafts")} (${found.filter((p) => p.draft).length})` },
            ]}
            value={status}
            onChange={filter(setStatus)}
          />
          <ListCount count={shown.length} />
          <ListBody empty={!shown.length && (pages.length ? t("pages.noMatch") : t("pages.none"))}>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
              {visible.map((p) => (
                <ListRow
                  key={p.path}
                  selected={p.path === selected}
                  onClick={() => select(p.path)}
                  media={
                    <span className="bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-md">
                      <FileText className="size-4" />
                    </span>
                  }
                  title={
                    <>
                      <span className="min-w-0 flex-1 truncate">{p.title}</span>
                      {p.language && p.language.length <= 5 && <span className={badge}>{p.language}</span>}
                      {p.draft ? <CircleDashed className="text-muted-foreground size-3.5 shrink-0" aria-label={t("collection.draft")} /> : <CircleCheck className="size-3.5 shrink-0 text-emerald-500" aria-label={t("collection.published")} />}
                    </>
                  }
                  subtitle={`${p.author || "—"} · ${p.modified ? timeAgo(p.modified, lang()) : p.url}`}
                />
              ))}
            </ul>
          </ListBody>
          <ListPager total={shown.length} page={currentPage} pageCount={pageCount} pageSize={pageSize} onPage={setPage} onPageSize={filter(setPageSize)} />
        </>
      }
    >
      <section className="bg-background flex min-h-[520px] min-w-0 flex-col overflow-hidden rounded-xl border lg:min-h-0">
        {creating ? (
          <NewPage api={`${api}/pages`} base={base} pages={pages} onClose={() => setCreating(false)} />
        ) : current ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{current.title}</p>
                <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-[11px]">
                  {current.modified && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3" /> {timeAgo(current.modified, lang())}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <User className="size-3" /> {current.author || "—"}
                  </span>
                  <span className={`${badge} ${current.draft ? "" : "border-emerald-500/30 text-emerald-600 dark:text-emerald-400"}`}>{current.draft ? t("collection.draft") : t("collection.published")}</span>
                  <span className={badge}>{current.kind === "astro" ? "Astro" : current.kind.toUpperCase()}</span>
                  {current.dynamic && <span className={badge}>{t("pages.dynamic")}</span>}
                  {current.language && <span className={badge}>{current.language}</span>}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {!current.dynamic && (
                  <a className={button("outline", "sm")} href={`${base}/editor?path=${encodeURIComponent(current.url)}`}>
                    <WandSparkles /> {t("pages.editVisual")}
                  </a>
                )}
                <a className={button("outline", "sm")} href={editHref(current)}>
                  <PencilLine /> {current.dynamic && current.collection ? t("pages.editName", { name: current.collection.label }) : t("collection.edit")}
                </a>
                {live && (
                  <a className={button("outline", "sm")} href={live} target="_blank" rel="noopener">
                    <Eye /> {t("collection.view")}
                  </a>
                )}
                <button type="button" className={button("ghost", "icon")} aria-label={t("pages.closePage")} title={t("pages.closePage")} onClick={() => select(null)}>
                  <X />
                </button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              {setupApi && canEdit && <SetupBanner api={setupApi} />}

              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className={sectionLabel}>{t("collection.status")}</dt>
                  <dd className="mt-1">{current.draft ? t("collection.draft") : t("collection.published")}</dd>
                </div>
                <div className="min-w-0">
                  <dt className={sectionLabel}>{t("pages.author")}</dt>
                  <dd className="mt-1">{current.author || "—"}</dd>
                </div>
                <div className="min-w-0">
                  <dt className={sectionLabel}>URL</dt>
                  <dd className="mt-1 truncate">
                    {live ? (
                      <a href={live} target="_blank" rel="noopener" className="text-primary hover:underline">
                        {live}
                      </a>
                    ) : (
                      <code>{current.url}</code>
                    )}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className={sectionLabel}>{t("collection.file")}</dt>
                  <dd className="mt-1 truncate">
                    <a href={`${githubBlob}${current.path}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 hover:underline">
                      <code>{current.path}</code> <ExternalLink className="size-3" />
                    </a>
                  </dd>
                </div>
              </dl>

              <div className="flex min-h-[28rem] flex-1 flex-col">
                <div className={`${sectionLabel} mb-2 flex items-center justify-between`}>
                  {t("pages.preview")}
                  {live && (
                    <a href={live} target="_blank" rel="noopener" className="normal-case hover:underline">
                      {t("websites.open")}
                    </a>
                  )}
                </div>
                {preview && !current.dynamic ? (
                  <SitePreview api={api} path={current.url} title={t("pages.previewOf", { name: current.title })} className="w-full flex-1 rounded-lg border bg-white" />
                ) : (
                  <p className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
                    {current.dynamic ? t("pages.dynamicPreview") : t("pages.noSiteUrl")}
                  </p>
                )}
              </div>
            </div>
          </>
        ) : (
          <p className="text-muted-foreground p-5 text-sm">{t("pages.selectHint")}</p>
        )}
      </section>
    </ListDetail>
  );
}

const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** New .astro page: a copy of another page's frontmatter and layout (header, footer) with an empty body, then the AI Editor to add components. */
function NewPage({ api, base, pages, onClose }: { api: string; base: string; pages: Page[]; onClose: () => void }) {
  // Static .astro pages only: a dynamic one ([slug].astro) makes its pages from data.
  const templates = pages.filter((p) => p.kind === "astro" && !/\[/.test(p.path.split("/").pop()!));
  const [name, setName] = useState("");
  const [slug, setSlug] = useState<string | null>(null);
  const [from, setFrom] = useState((templates.find((p) => !/\/(index|404)\.astro$/.test(p.path)) ?? templates[0])?.path ?? "");
  const [state, setState] = useState<{ busy?: boolean; error?: string; review?: { number: number; url: string } }>({});
  const url = slug ?? slugify(name);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ busy: true });
    try {
      const res = await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ create: { name, slug: url, from } }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? res.statusText);
      if (body.data.review) return setState({ review: body.data.review });
      // The new page's address: the template's, with its last segment swapped (an index page's folder gets one more).
      const tpl = templates.find((p) => p.path === from)!;
      const address = /(^|\/)index\.astro$/.test(from) ? `${tpl.url.replace(/\/?$/, "/")}${url}` : tpl.url.replace(/[^/]+(\/?)$/, `${url}$1`);
      location.href = `${base}/editor?path=${queryValue(address)}&components=1`;
    } catch (err: any) {
      setState({ error: err.message });
    }
  };

  return (
    <form className="flex flex-col gap-4 p-5" onSubmit={create}>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">{t("pages.new")}</h2>
        <button type="button" className={button("ghost", "icon")} aria-label={t("common.close")} title={t("common.close")} onClick={onClose}>
          <X />
        </button>
      </div>
      <p className="text-muted-foreground max-w-xl text-sm">{t("pages.newHelp")}</p>
      <label className="grid max-w-md min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5 text-sm">
        <span className={sectionLabel}>{t("general.name")}</span>
        <input className={`${inputClass} min-w-0`} value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </label>
      <label className="grid max-w-md min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5 text-sm">
        <span className={sectionLabel}>URL</span>
        <input className={`${inputClass} min-w-0`} value={url} onChange={(e) => setSlug(e.target.value)} pattern="[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*" title="a-z, 0-9, - and /" required />
      </label>
      <label className="grid max-w-md min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5 text-sm">
        <span className={sectionLabel}>{t("pages.startFrom")}</span>
        <select className={`${inputClass} min-w-0`} value={from} onChange={(e) => setFrom(e.target.value)} required>
          {templates.map((p) => (
            <option key={p.path} value={p.path}>
              {p.title} ({p.path.replace(/^src\/pages\//, "")})
            </option>
          ))}
        </select>
      </label>
      {state.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {state.review ? (
        <p className="text-sm">
          {t("pages.prOpened")}{" "}
          <a className="underline" href={state.review.url} target="_blank" rel="noopener">
            #{state.review.number}
          </a>
        </p>
      ) : (
        <div>
          <button type="submit" className={button("primary", "sm")} disabled={state.busy || !from}>
            <FilePlus /> {state.busy ? t("home.creating") : t("pages.createPage")}
          </button>
        </div>
      )}
    </form>
  );
}

/** Page settings need the gitupcms components in the site's layout: opens the pull request that adds them. */
export function SetupBanner({ api }: { api: string }) {
  const [setup, setSetup] = useState<{ busy?: boolean; error?: string; pr?: { number: number; url: string } }>({});
  const openSetup = async () => {
    setSetup({ busy: true });
    try {
      const res = await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ setup: true }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? res.statusText);
      setSetup({ pr: body.data.review });
    } catch (e: any) {
      setSetup({ error: e.message });
    }
  };

  return (
    <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
      {setup.pr ? (
        <p>
          {t("pages.setupOpened")}{" "}
          <a className="underline" href={setup.pr.url} target="_blank" rel="noopener">
            #{setup.pr.number}
          </a>
          . {t("pages.setupNext")}
        </p>
      ) : (
        <>
          <p className="max-w-2xl">
            {t("pages.setupHelp")}
          </p>
          <div className="flex items-center gap-2">
            {setup.error && <span role="alert" className="text-destructive text-xs">{setup.error}</span>}
            <button type="button" className={button("primary", "sm")} disabled={setup.busy} onClick={openSetup}>
              {setup.busy ? t("configure.opening") : t("pages.openSetup")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
