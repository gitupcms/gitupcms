import { useState, type ReactNode } from "react";
import { ChevronDown, Code, Earth, ExternalLink, FilePen, ImageIcon, Lock, Save, Search, Settings2, Share2, Sparkles, Braces, WandSparkles } from "lucide-react";
import { Select } from "@/components/ui/select/react";
import { SitePreview } from "@/components/app/SitePreview";
import { toRepoPath } from "@/components/editor/paths";
import { SetupBanner } from "@/components/manage/PagesBrowser";
import { MediaPicker, localDateTime, type PickerLibrary } from "@/components/editor/EntryForm";
import { button, inputClass, sectionLabel } from "@/components/ui/island";
import type { PageSettings } from "@/lib/pagesettings";
import { t } from "@/lib/i18n-react";

type Props = {
  api: string;
  route: string;
  file: { sha: string | null; value: PageSettings };
  /** What the page shows when a setting is empty. */
  defaults: { title: string; url: string };
  /** Site URL for previews, if the site has one and the page has a fixed address. */
  siteUrl: string | null;
  /** Languages of a page that serves several (astro.config i18n), with the page's address in each. */
  languages: { code: string; default: boolean; url: string }[];
  /** The page can be shown through the preview proxy (a preview URL, or astro dev run here). */
  preview: boolean;
  contentHref: string | null;
  visualHref: string;
  libraries: PickerLibrary[];
  readOnly: boolean;
  /** Setup pull request API, when the site's layout doesn't read page settings yet. */
  setupApi: string | null;
};

/** Fields that differ per language; the others are shared by all of a page's languages. */
const TEXT = new Set(["title", "seo.title", "seo.description", "seo.canonical", "og.title", "og.description", "search.title", "search.description"]);
const SAME_AS = ["og.title", "og.description", "og.image", "search.title", "search.description", "search.image"];
const read = (o: unknown, path: string): any => path.split(".").reduce((x: any, k) => x?.[k], o);
const write = (o: any, [k, ...rest]: string[], value: unknown): any => ({ ...o, [k]: rest.length ? write(o?.[k] ?? {}, rest, value) : value });
const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames([document.documentElement.lang || "en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};

const textarea = `${inputClass} min-h-24 py-2 font-mono text-xs`;
const label = `${sectionLabel} mb-1.5 block`;

function Section({ icon, title, children, open = false }: { icon: ReactNode; title: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-b last:border-b-0">
      <summary className="hover:bg-muted/50 flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium [&_svg]:size-4">
        {icon} {title} <ChevronDown className="text-muted-foreground ml-auto transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-4 px-4 pt-1 pb-5">{children}</div>
    </details>
  );
}

function Check({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 accent-current" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /> {children}
    </label>
  );
}

/** Page settings (Pages → Edit), saved to src/content/page-settings.json under the page's Astro route. */
export default function PageSettingsEditor({ api, route, file, defaults, siteUrl, languages, preview, contentHref, visualHref, libraries, readOnly, setupApi }: Props) {
  const [saved, setSaved] = useState(file);
  const [v, setV] = useState<PageSettings>(file.value);
  // The language being edited; null is the default language (the top-level keys).
  const [lang, setLang] = useState<string | null>(null);
  const at = (path: string) => (lang && TEXT.has(path) ? `translations.${lang}.${path}` : path);
  // "Same as …" boxes: unticked fields hold their own value, even while empty.
  const [own, setOwn] = useState(() => new Set([null, ...languages.map((l) => l.code)].flatMap((l) => SAME_AS.map((k) => (l && TEXT.has(k) ? `translations.${l}.${k}` : k))).filter((k) => read(v, k))));
  const isOwn = (path: string) => own.has(at(path));
  const [picking, setPicking] = useState<null | "og" | "search">(null);
  const [status, setStatus] = useState<{ busy?: boolean; error?: string; message?: string }>({});
  const dirty = JSON.stringify(v) !== JSON.stringify(saved.value);

  const set = (path: string, value: unknown) => setV((old) => write(old, at(path).split("."), value));
  const get = (path: string): string => read(v, at(path)) ?? "";
  const sameAs = (path: string, fallback: string) => ({
    checked: !isOwn(path),
    onChange: (same: boolean) => {
      setOwn((s) => { const n = new Set(s); same ? n.delete(at(path)) : n.add(at(path)); return n; });
      set(path, same ? "" : get(path) || fallback);
    },
  });

  const name = get("title") || defaults.title;
  const seoTitle = get("seo.title") || name;
  const seoDescription = get("seo.description");
  const ogTitle = (isOwn("og.title") && get("og.title")) || seoTitle;
  const ogDescription = (isOwn("og.description") && get("og.description")) || seoDescription;
  const ogImage = (isOwn("og.image") && get("og.image")) || "";
  const pageUrl = languages.find((l) => l.code === lang)?.url ?? languages.find((l) => l.default)?.url ?? defaults.url;
  const live = siteUrl ? new URL(pageUrl, siteUrl).href : null;
  const host = live ? new URL(live).host : "";
  // Images picked from the repo are paths relative to the settings file (or /… in public/): show them from the repo.
  const imageSrc = (value: string) => {
    const repoPath = toRepoPath(value, "src/content/page-settings.json");
    return repoPath ? `${api}/raw?path=${encodeURIComponent(repoPath)}` : value;
  };

  const input = (path: string, placeholder = "", disabled = false, type = "text") => (
    <input id={`ps-${path.replace(".", "-")}`} type={type} className={`${inputClass} h-9`} value={get(path)} placeholder={placeholder} disabled={readOnly || disabled} onChange={(e) => set(path, e.target.value)} />
  );
  const area = (path: string, placeholder = "", disabled = false) => (
    <textarea id={`ps-${path.replace(".", "-")}`} className={textarea.replace("font-mono text-xs", "")} value={get(path)} placeholder={placeholder} disabled={readOnly || disabled} onChange={(e) => set(path, e.target.value)} />
  );

  const generateSchema = () =>
    set("schema", JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: seoTitle, ...(seoDescription && { description: seoDescription }), ...(live && { url: live }) }, null, 2));

  const save = async () => {
    setStatus({ busy: true });
    try {
      const res = await fetch(`${api}/pages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ route, sha: saved.sha, value: v }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? res.statusText);
      const { review, sha, value } = body.data;
      setSaved({ sha, value });
      setV(value);
      setStatus({ message: review ? t("pages.sentReview", { n: review.number }) : t("seo.saved") });
    } catch (e: any) {
      setStatus({ error: e.message });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-medium">{name}</h1>
          <p className="text-muted-foreground text-xs"><code>{pageUrl}</code> · {t("pages.savedUnder")} <code>{route}</code></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {languages.length > 1 && (
            <Select
              aria-label={t("header.language")}
              className="w-48"
              value={lang ?? languages.find((l) => l.default)!.code}
              onChange={(code) => setLang(languages.find((l) => l.code === code)?.default ? null : code)}
              options={languages.map((l) => ({ value: l.code, label: l.default ? t("pages.defaultLang", { name: languageName(l.code) }) : languageName(l.code) }))}
            />
          )}
          {status.error && <span role="alert" className="text-destructive text-sm">{status.error}</span>}
          {status.message && !dirty && <span className="text-muted-foreground text-sm">{status.message}</span>}
          <a className={button("outline")} href={visualHref}><WandSparkles /> {t("pages.editVisual")}</a>
          {contentHref && <a className={button("outline")} href={contentHref}><FilePen /> {t("pages.editContent")}</a>}
          {live && <a className={button("outline")} href={live} target="_blank" rel="noopener"><ExternalLink /> {t("collection.view")}</a>}
          {!readOnly && <button type="button" className={button("primary")} disabled={!dirty || status.busy} onClick={save}><Save /> {status.busy ? t("media.saving") : t("seo.save")}</button>}
        </div>
      </div>

      {setupApi && <SetupBanner api={setupApi} />}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-h-[32rem] flex-col rounded-xl border lg:sticky lg:top-4 lg:h-[calc(100svh-10rem)]">
          <div className="text-muted-foreground border-b px-3 py-2 text-xs">{live ?? pageUrl}</div>
          {preview ? <SitePreview api={api} path={pageUrl} title={t("pages.previewOf", { name })} className="w-full flex-1 rounded-b-xl bg-white" /> : <p className="text-muted-foreground m-auto p-8 text-center text-sm">{t("pages.noPreview")}</p>}
        </div>

        <div className="grid gap-4">
          <div className="rounded-xl border p-4">
            <h2 className="mb-4 font-medium">{t("collection.publish")}</h2>
            <div className="grid gap-4">
              <div><label htmlFor="ps-publishAt" className={label}>{t("pages.publishAt")}</label>{/* Saved as UTC (ISO), so the site's build server publishes at the time the editor picked, whatever its time zone. */}
                <input id="ps-publishAt" type="datetime-local" className={`${inputClass} h-9`} value={localDateTime(get("publishAt")) ?? ""} disabled={readOnly} onChange={(e) => set("publishAt", e.target.value ? new Date(e.target.value).toISOString() : "")} /></div>
              <div><label htmlFor="ps-author" className={label}>{t("pages.author")}</label>{input("author")}</div>
            </div>
          </div>

          <div className="rounded-xl border">
            <div className="border-b p-4">
              <h2 className="font-medium">{t("pages.settings")}</h2>
              <p className="text-muted-foreground text-sm">{t("pages.settingsSub")}</p>
              {lang && <p className="text-muted-foreground mt-2 text-xs">{t("pages.editingLang", { lang: languageName(lang) })}</p>}
            </div>

            <Section icon={<Settings2 />} title={t("pages.sec.general")}>
              <div>
                <label htmlFor="ps-title" className={label}>{t("pages.pageName")}</label>
                {input("title", defaults.title)}
                <p className="text-muted-foreground mt-1.5 text-xs">{t("pages.titleHint")}</p>
              </div>
            </Section>

            <Section icon={<Lock />} title={t("pages.sec.access")}>
              <div className="rounded-lg border p-3">
                <p className="text-sm font-medium">{v.draft ? t("collection.draft") : t("pages.public")}</p>
                <p className="text-muted-foreground text-xs">{v.draft ? t("pages.draftHint") : t("pages.publicHint")}</p>
              </div>
              <Check checked={Boolean(v.draft)} onChange={(x) => set("draft", x)} disabled={readOnly}>{t("pages.draftCheck")}</Check>
              <p className="text-muted-foreground text-xs">{t("pages.staticNote")}</p>
            </Section>

            <Section icon={<Search />} title={t("pages.sec.seo")}>
              <div className="rounded-lg border p-3">
                <p className="text-muted-foreground truncate text-xs">{host}{pageUrl}</p>
                <p className="truncate text-blue-600 dark:text-blue-400">{seoTitle}</p>
                {seoDescription && <p className="text-muted-foreground line-clamp-2 text-xs">{seoDescription}</p>}
              </div>
              {!seoDescription && <p className="text-muted-foreground text-xs">• {t("pages.noDescription")}</p>}
              <div><label htmlFor="ps-seo-title" className={label}>{t("pages.titleTag")}</label>{input("seo.title", name)}</div>
              <div><label htmlFor="ps-seo-description" className={label}>{t("pages.metaDescription")}</label>{area("seo.description")}</div>
              <div>
                <label htmlFor="ps-seo-canonical" className={label}>{t("pages.canonical")}</label>
                {input("seo.canonical", live ?? "")}
                <p className="text-muted-foreground mt-1.5 text-xs">{t("pages.canonicalHint")}</p>
              </div>
              <div>
                <Check checked={!v.seo?.noindex} onChange={(x) => set("seo.noindex", !x)} disabled={readOnly}>{t("pages.sitemapIndexing")}</Check>
                <p className="text-muted-foreground mt-1.5 text-xs">{t("pages.noindexHint")}</p>
              </div>
            </Section>

            <Section icon={<Share2 />} title={t("pages.sec.og")}>
              <div className="overflow-hidden rounded-lg border">
                <div className="bg-muted grid aspect-[1.91/1] place-items-center">{ogImage ? <img src={imageSrc(ogImage)} alt="" className="size-full object-cover" /> : <ImageIcon className="text-muted-foreground size-6" />}</div>
                <div className="p-3">
                  <p className="text-muted-foreground text-xs">{host}</p>
                  <p className="truncate text-sm font-medium">{ogTitle}</p>
                </div>
              </div>
              <ul className="text-muted-foreground list-disc pl-4 text-xs">
                {!ogDescription && <li>{t("pages.noDescription")}</li>}
                {!ogImage && <li>{t("pages.noShareImage")}</li>}
              </ul>
              <div>
                <label htmlFor="ps-og-title" className={label}>{t("pages.ogTitle")}</label>
                {input("og.title", seoTitle, !isOwn("og.title"))}
                <div className="mt-2"><Check {...sameAs("og.title", seoTitle)} disabled={readOnly}>{t("pages.sameSeoTitle")}</Check></div>
              </div>
              <div>
                <label htmlFor="ps-og-description" className={label}>{t("pages.ogDescription")}</label>
                {area("og.description", seoDescription, !isOwn("og.description"))}
                <div className="mt-2"><Check {...sameAs("og.description", seoDescription)} disabled={readOnly}>{t("pages.sameSeoDescription")}</Check></div>
              </div>
              <div>
                <label htmlFor="ps-og-image" className={label}>{t("pages.ogImage")}</label>
                {input("og.image", "https://…", !isOwn("og.image"))}
                <div className="mt-2"><Check {...sameAs("og.image", "")} disabled={readOnly}>{t("pages.sameThemeImage")}</Check></div>
                {!readOnly && <button type="button" className={`${button("ghost", "sm")} mt-2 w-full`} onClick={() => setPicking("og")}><ImageIcon /> {t("pages.chooseImage")}</button>}
              </div>
            </Section>

            <Section icon={<Earth />} title={t("pages.sec.search")}>
              <Check checked={Boolean(v.search?.exclude)} onChange={(x) => set("search.exclude", x)} disabled={readOnly}>{t("pages.excludeSearch")}</Check>
              <div>
                <label htmlFor="ps-search-title" className={label}>{t("pages.searchTitle")}</label>
                {input("search.title", seoTitle, !isOwn("search.title"))}
                <div className="mt-2"><Check {...sameAs("search.title", seoTitle)} disabled={readOnly}>{t("pages.sameSeoTitle")}</Check></div>
              </div>
              <div>
                <label htmlFor="ps-search-description" className={label}>{t("pages.searchDescription")}</label>
                {area("search.description", seoDescription, !isOwn("search.description"))}
                <div className="mt-2"><Check {...sameAs("search.description", seoDescription)} disabled={readOnly}>{t("pages.sameSeoDescription")}</Check></div>
              </div>
              <div>
                <label htmlFor="ps-search-image" className={label}>{t("pages.searchImage")}</label>
                {input("search.image", ogImage, !isOwn("search.image"))}
                <div className="mt-2"><Check {...sameAs("search.image", ogImage)} disabled={readOnly}>{t("pages.sameOgImage")}</Check></div>
                {!readOnly && <button type="button" className={`${button("ghost", "sm")} mt-2 w-full`} onClick={() => setPicking("search")}><ImageIcon /> {t("pages.chooseImage")}</button>}
              </div>
            </Section>

            <Section icon={<Braces />} title={t("pages.sec.schema")}>
              <p className="text-muted-foreground text-xs">{t("pages.schemaHelp")}</p>
              <div>
                <label htmlFor="ps-schema" className={label}>{t("pages.jsonLd")}</label>
                {!readOnly && <button type="button" className={`${button("outline", "sm")} mb-2`} onClick={generateSchema}><Sparkles /> {t("pages.generateSchema")}</button>}
                <textarea id="ps-schema" className={`${textarea} min-h-40`} value={get("schema")} disabled={readOnly} onChange={(e) => set("schema", e.target.value)} />
              </div>
              <p className="text-muted-foreground text-xs">{t("pages.schemaNote")}</p>
            </Section>

            <Section icon={<Code />} title={t("pages.sec.code")}>
              <p className="text-muted-foreground text-xs">{t("pages.codeHelp")}</p>
              <div><label htmlFor="ps-head" className={label}>{t("pages.headCode")}</label><textarea id="ps-head" className={textarea} value={get("head")} placeholder={'<meta name="example" content="value">'} disabled={readOnly} onChange={(e) => set("head", e.target.value)} /></div>
              <div><label htmlFor="ps-body" className={label}>{t("pages.bodyCode")}</label><textarea id="ps-body" className={textarea} value={get("body")} placeholder="<script>…</script>" disabled={readOnly} onChange={(e) => set("body", e.target.value)} /></div>
            </Section>
          </div>
        </div>
      </div>

      {picking && (
        <MediaPicker
          api={api}
          libraries={libraries}
          entryPath="src/content/page-settings.json"
          onPick={(url) => {
            setOwn((s) => new Set(s).add(at(`${picking}.image`)));
            set(`${picking}.image`, url);
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}
