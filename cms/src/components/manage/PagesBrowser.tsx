import { useState } from "react";
import { CircleCheck, CircleDashed, Clock, ExternalLink, Eye, FilePlus, FileText, PencilLine, Plus, User, WandSparkles, X } from "lucide-react";
import { ListBody, ListCount, ListDetail, ListHeader, ListPager, ListRow, ListSearch, ListTabs, paginate } from "@/components/app/ListDetail";
import { SitePreview } from "@/components/app/SitePreview";
import { button, inputClass, sectionLabel } from "@/components/ui/island";
import { timeAgo } from "@/lib/time";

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
            title="Pages"
            subtitle={`${pages.length} pages in src/pages`}
            actions={
              <div className="flex items-center gap-1.5">
                {canEdit && (
                  <button type="button" className={`${button("outline", "icon")} rounded-full shadow-xs`} aria-label="New page" title="New page" onClick={() => setCreating(true)}>
                    <FilePlus />
                  </button>
                )}
                {newHref && (
                  <a className={`${button("outline", "icon")} rounded-full shadow-xs`} href={newHref} aria-label="New Markdown page" title="New Markdown page">
                    <Plus />
                  </a>
                )}
              </div>
            }
          />
          <ListSearch label="Search pages" value={query} onChange={filter(setQuery)} />
          <ListTabs
            tabs={[
              { id: "all", label: `All (${found.length})` },
              { id: "published", label: `Published (${found.filter((p) => !p.draft).length})` },
              { id: "draft", label: `Drafts (${found.filter((p) => p.draft).length})` },
            ]}
            value={status}
            onChange={filter(setStatus)}
          />
          <ListCount count={shown.length} />
          <ListBody empty={!shown.length && (pages.length ? "No pages match." : "This site has no pages: Astro makes one of every .astro, .md or .mdx file in src/pages.")}>
            <ul className="grid gap-0.5">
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
                      <span className="truncate">{p.title}</span>
                      {p.language && p.language.length <= 5 && <span className={badge}>{p.language}</span>}
                      {p.draft ? <CircleDashed className="text-muted-foreground size-3.5 shrink-0" aria-label="Draft" /> : <CircleCheck className="size-3.5 shrink-0 text-emerald-500" aria-label="Published" />}
                    </>
                  }
                  subtitle={`${p.author || "—"} · ${p.modified ? timeAgo(p.modified) : p.url}`}
                />
              ))}
            </ul>
          </ListBody>
          <ListPager total={shown.length} page={currentPage} pageCount={pageCount} pageSize={pageSize} onPage={setPage} onPageSize={filter(setPageSize)} />
        </>
      }
    >
      <section className="bg-background flex min-h-[520px] flex-col overflow-hidden rounded-xl border lg:min-h-0">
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
                      <Clock className="size-3" /> {timeAgo(current.modified)}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <User className="size-3" /> {current.author || "—"}
                  </span>
                  <span className={`${badge} ${current.draft ? "" : "border-emerald-500/30 text-emerald-600 dark:text-emerald-400"}`}>{current.draft ? "Draft" : "Published"}</span>
                  <span className={badge}>{current.kind === "astro" ? "Astro" : current.kind.toUpperCase()}</span>
                  {current.dynamic && <span className={badge}>Dynamic</span>}
                  {current.language && <span className={badge}>{current.language}</span>}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {!current.dynamic && (
                  <a className={button("outline", "sm")} href={`${base}/editor?path=${encodeURIComponent(current.url)}`}>
                    <WandSparkles /> Edit with Visual
                  </a>
                )}
                <a className={button("outline", "sm")} href={editHref(current)}>
                  <PencilLine /> {current.dynamic && current.collection ? `Edit ${current.collection.label}` : "Edit"}
                </a>
                {live && (
                  <a className={button("outline", "sm")} href={live} target="_blank" rel="noopener">
                    <Eye /> View
                  </a>
                )}
                <button type="button" className={button("ghost", "icon")} aria-label="Close page" title="Close page" onClick={() => select(null)}>
                  <X />
                </button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              {setupApi && canEdit && <SetupBanner api={setupApi} />}

              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className={sectionLabel}>Status</dt>
                  <dd className="mt-1">{current.draft ? "Draft" : "Published"}</dd>
                </div>
                <div>
                  <dt className={sectionLabel}>Author</dt>
                  <dd className="mt-1">{current.author || "—"}</dd>
                </div>
                <div>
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
                <div>
                  <dt className={sectionLabel}>File</dt>
                  <dd className="mt-1 truncate">
                    <a href={`${githubBlob}${current.path}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 hover:underline">
                      <code>{current.path}</code> <ExternalLink className="size-3" />
                    </a>
                  </dd>
                </div>
              </dl>

              <div className="flex min-h-[28rem] flex-1 flex-col">
                <div className={`${sectionLabel} mb-2 flex items-center justify-between`}>
                  Preview
                  {live && (
                    <a href={live} target="_blank" rel="noopener" className="normal-case hover:underline">
                      Open
                    </a>
                  )}
                </div>
                {preview && !current.dynamic ? (
                  <SitePreview api={api} path={current.url} title={`Preview of ${current.title}`} className="w-full flex-1 rounded-lg border bg-white" />
                ) : (
                  <p className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
                    {current.dynamic ? "This page shows the entries of a collection: preview them from the collection." : "Set the site URL (Configure site, or `site` in astro.config) to preview pages here."}
                  </p>
                )}
              </div>
            </div>
          </>
        ) : (
          <p className="text-muted-foreground p-5 text-sm">Select a page to see its details.</p>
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
      const t = templates.find((p) => p.path === from)!;
      const address = /(^|\/)index\.astro$/.test(from) ? `${t.url.replace(/\/?$/, "/")}${url}` : t.url.replace(/[^/]+(\/?)$/, `${url}$1`);
      location.href = `${base}/editor?path=${queryValue(address)}&components=1`;
    } catch (err: any) {
      setState({ error: err.message });
    }
  };

  return (
    <form className="flex flex-col gap-4 p-5" onSubmit={create}>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">New page</h2>
        <button type="button" className={button("ghost", "icon")} aria-label="Close" title="Close" onClick={onClose}>
          <X />
        </button>
      </div>
      <p className="text-muted-foreground max-w-xl text-sm">The new page keeps the layout of the page it starts from (header, footer, …) with an empty body. Add components to it in the AI Editor next.</p>
      <label className="grid max-w-md gap-1.5 text-sm">
        <span className={sectionLabel}>Name</span>
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </label>
      <label className="grid max-w-md gap-1.5 text-sm">
        <span className={sectionLabel}>URL</span>
        <input className={inputClass} value={url} onChange={(e) => setSlug(e.target.value)} pattern="[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*" title="a-z, 0-9, - and /" required />
      </label>
      <label className="grid max-w-md gap-1.5 text-sm">
        <span className={sectionLabel}>Start from</span>
        <select className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} required>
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
          Pull request opened for review:{" "}
          <a className="underline" href={state.review.url} target="_blank" rel="noopener">
            #{state.review.number}
          </a>
        </p>
      ) : (
        <div>
          <button type="submit" className={button("primary", "sm")} disabled={state.busy || !from}>
            <FilePlus /> {state.busy ? "Creating…" : "Create page"}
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
          Setup pull request opened:{" "}
          <a className="underline" href={setup.pr.url} target="_blank" rel="noopener">
            #{setup.pr.number}
          </a>
          . Run your package manager's install on its branch (to update the lockfile), remove the layout's own title and meta tags if PageSeo should own them, then merge.
        </p>
      ) : (
        <>
          <p className="max-w-2xl">
            Page settings (SEO, sharing, schema, page code) need two small components in this site's layout. Gitupcms opens a pull request that adds them; no new packages.
          </p>
          <div className="flex items-center gap-2">
            {setup.error && <span role="alert" className="text-destructive text-xs">{setup.error}</span>}
            <button type="button" className={button("primary", "sm")} disabled={setup.busy} onClick={openSetup}>
              {setup.busy ? "Opening…" : "Open setup pull request"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
