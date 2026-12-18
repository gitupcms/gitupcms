import { useEffect, useMemo, useState } from "react";
import { Check, ExternalLink, Globe, LayoutTemplate, Loader2, MapPin, Search, Star, X } from "lucide-react";
import { button, inputClass, tabList, tabTrigger } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";
import { countryCode, countryForLocale, defaultAreaType, levelsFor, placeExamples, splitPlaces, COUNTRY_CODES } from "@/lib/areas";
import { t, type Key } from "@/lib/i18n-react";
import { placeRepoName as repoName, placeSettings, type Place } from "@/lib/place";

type City = { label: string; lat: string; lon: string; country: string };
type Template = { id: string; name: string; thumbnail: string | null; lang: string | null; languages: string[] | null; geoPages: boolean };
type Made = { state: "waiting" | "creating" | "done" | "failed"; name: string; url?: string; error?: string; notes?: string[] };

const STEPS = ["maps.stepSearch", "maps.choose", "maps.template", "maps.stepCreate"] as const;
const SIZES = [
  { depth: 1, n: 20 },
  { depth: 2, n: 40 },
  { depth: 3, n: 60 },
  { depth: 5, n: 100 },
];

// Same checks as the template dialog on the home page (and checkLocale() in src/lib/i18nkit.ts).
const LOCALE = /^[a-z]{2}(-([a-z]{4}|[a-z]{2}|\d{3}))?$/;
const MISTAKES: Record<string, string> = { jp: "ja", cn: "zh-cn", eng: "en", ger: "de", gr: "el", dk: "da", cz: "cs", ua: "uk", "en-uk": "en-gb" };
const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames([document.documentElement.lang || "en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};
const regionName = (code: string) => {
  if (code === "OTHER") return t("home.geoCountryOther");
  try {
    return new Intl.DisplayNames([document.documentElement.lang || "en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
};

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
const api = async (url: string, init?: RequestInit) => {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({ error: t("members.unexpected") }));
  if (!res.ok) throw new Error(body.error);
  return body.data;
};

/** Google Maps → client sites, in four steps: search, pick the businesses, pick a template, create. */
export default function MapsWizard({ templates, accounts }: { templates: Template[]; accounts: string[] }) {
  const [step, setStep] = useState(0);
  const [what, setWhat] = useState("");
  const [where, setWhere] = useState("");
  const [cities, setCities] = useState<City[]>([]);
  const [city, setCity] = useState<City | null>(null);
  const [depth, setDepth] = useState(1);
  const [mode, setMode] = useState<"search" | "link">(location.search.includes("from=link") ? "link" : "search");
  const [link, setLink] = useState("");
  // The services of one chosen business, editable: the engine reads the owner's own list for a linked business only, so it can be pasted here too.
  const [servicesText, setServicesText] = useState<string | null>(null);
  // When Google has no Services list: services the AI suggests for the business, to pick from.
  const [suggested, setSuggested] = useState<{ id: string; lang: string; list: string[]; busy: boolean } | null>(null);
  const [job, setJob] = useState<{ id: string; percent: number; places: number; link?: boolean } | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<"all" | "none" | "has">("none");
  const [template, setTemplate] = useState(templates[0]?.id ?? "");
  const [owner, setOwner] = useState(accounts[0] ?? "");
  const [i18nOn, setI18nOn] = useState(false);
  const [locales, setLocales] = useState<string[]>([]);
  const [def, setDef] = useState("");
  const [prefix, setPrefix] = useState(false);
  const [geoPages, setGeoPages] = useState(false);
  const [geoCountry, setGeoCountry] = useState("OTHER");
  const [geoAreaType, setGeoAreaType] = useState("city");
  const [geoParent, setGeoParent] = useState("");
  const [geoPlaces, setGeoPlaces] = useState("");
  const [localeInput, setLocaleInput] = useState("");
  const [localeError, setLocaleError] = useState("");
  const [made, setMade] = useState<Record<string, Made>>({});
  const [error, setError] = useState("");

  // Where: cities as you type.
  useEffect(() => {
    if (city?.label === where || where.trim().length < 2) return setCities([]);
    const timer = setTimeout(() => api(`/api/maps/cities?q=${encodeURIComponent(where)}`).then(setCities, () => setCities([])), 250);
    return () => clearTimeout(timer);
  }, [where]);

  // While Google Maps is searched.
  useEffect(() => {
    if (!job) return;
    const timer = setTimeout(async () => {
      try {
        const r = await api(`/api/maps/jobs/${job.id}`);
        if (r.status === "failed") throw new Error(r.error || t("maps.searchFailed"));
        if (r.status !== "ok") return setJob({ ...job, percent: r.progress?.percent ?? 0, places: r.progress?.places ?? 0 });
        setJob(null);
        setPlaces(r.places);
        if (job.link) {
          // A pasted link names one business: the one with its Google id, else the same name (it is the only result when Google opened it directly).
          const byId = r.kgmid ? r.places.filter((p: Place) => p.kgmid === r.kgmid) : [];
          const exact = byId.length ? byId : r.places.filter((p: Place) => p.title.trim().toLowerCase() === String(r.query).trim().toLowerCase());
          // Google lists the business in the visitor's language (Özgen → Ozgen); the link has the name as its owner wrote it.
          if (byId.length) setPlaces(r.places.map((p: Place) => (p.kgmid === r.kgmid ? { ...p, title: r.query } : p)));
          setFilter("all");
          setPicked(new Set((exact.length ? exact : r.places.slice(0, 1)).map((p: Place) => p.id)));
        } else {
          // Businesses without a website are the ones that need a site.
          setPicked(new Set(r.places.filter((p: Place) => !p.website).map((p: Place) => p.id)));
        }
        setStep(1);
      } catch (e: any) {
        setJob(null);
        setError(e.message);
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [job]);

  const chosen = templates.find((t) => t.id === template);
  // Location pages belong to the template: switching templates starts the choice again (off).
  useEffect(() => setGeoPages(false), [template]);
  // A multilingual template offers its own languages only, and always asks for the sites' language.
  const available = chosen?.languages ?? null;
  // The sites' language defaults to the searched city's country (TR → tr) when the template has it.
  useEffect(() => {
    if (step !== 2) return;
    const country = (city?.country || places.find((p) => picked.has(p.id))?.country || "").toLowerCase();
    const start = available?.includes(country) ? country : (chosen?.lang ?? available?.[0] ?? "en");
    setI18nOn(false);
    setLocales([start]);
    setDef(start);
    setLocaleError("");
    // Location pages: the business's country, else the language's (TR → TR, en → US…).
    const geo = countryCode(places.find((p) => picked.has(p.id))?.country || city?.country || "") ?? countryForLocale(start);
    setGeoCountry(geo);
    setGeoAreaType(defaultAreaType(geo));
    setGeoParent("");
  }, [template, city, step === 2]);
  const pickDefault = (v: string) => (setDef(v), i18nOn || setLocales([v]));
  const toggleI18n = (on: boolean) => (setI18nOn(on), on || setLocales([def]));
  const addLocale = () => {
    const code = localeInput.trim().toLowerCase().replace(/_/g, "-").replace(/,$/, "");
    if (!code) return;
    const problem = MISTAKES[code]
      ? t("home.notCode", { code, fix: MISTAKES[code] })
      : !LOCALE.test(code)
        ? t("home.useCode")
        : available && !available.includes(code)
          ? t("home.noContentIn", { code, list: available.join(", ") })
          : "";
    setLocaleError(problem);
    if (problem) return;
    if (!locales.includes(code)) setLocales([...locales, code]);
    setLocaleInput("");
  };
  // As on the home page: null leaves a single-language template as it is; a multilingual one keeps only the picked language(s).
  const i18n = !available && (!i18nOn || locales.length < 2) ? null : { locales: i18nOn ? locales : [def], defaultLocale: def, prefixDefaultLocale: i18nOn && prefix };
  // The country's own levels: the parent field only exists below the top level.
  const geoLevels = levelsFor(geoCountry);
  const geoLevelIndex = geoLevels.findIndex((l) => l.key === geoAreaType);
  const geoParentKey = geoLevelIndex > 0 ? geoLevels[geoLevelIndex - 1].labelKey : null;
  const pickGeoCountry = (value: string) => (setGeoCountry(value), setGeoAreaType(defaultAreaType(value)), setGeoParent(""));

  const counts = { all: places.length, none: places.filter((p) => !p.website).length, has: places.filter((p) => p.website).length };
  const shown = useMemo(() => places.filter((p) => (filter === "all" ? true : filter === "none" ? !p.website : Boolean(p.website))), [places, filter]);
  const selected = places.filter((p) => picked.has(p.id));
  const only = selected.length === 1 ? selected[0] : null;
  useEffect(() => {
    if (step !== 2 || !only || only.services?.length || suggested?.id === only.id && suggested.lang === def) return;
    const lang = def;
    setSuggested({ id: only.id, lang, list: [], busy: true });
    api("/api/maps/services", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: only.title, categories: only.categories, description: only.description, lang }) })
      .then((r) => setSuggested((c) => (c?.lang === lang ? { id: only.id, lang, list: r.services ?? [], busy: false } : c)), () => setSuggested((c) => (c?.lang === lang ? { id: only.id, lang, list: [], busy: false } : c)));
  }, [step === 2, only?.id, def]);
  const allShown = shown.length > 0 && shown.every((p) => picked.has(p.id));
  const toggle = (ids: string[], on: boolean) => setPicked((s) => new Set(on ? [...s, ...ids] : [...s].filter((id) => !ids.includes(id))));

  // One business by its Google Maps link; the browser's language and country say how Google lists it.
  const searchLink = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      const [lang, region] = navigator.language.toLowerCase().split("-");
      const { id } = await api("/api/maps/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ link, lang, country: region }) });
      setJob({ id, percent: 0, places: 0, link: true });
    } catch (e: any) {
      setError(e.message);
    }
  };

  const search = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      const { id } = await api("/api/maps/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what, city, depth }) });
      setJob({ id, percent: 0, places: 0 });
    } catch (e: any) {
      setError(e.message);
    }
  };

  // The owner's Services list when Google has one (a place found by its link), else its categories.
  const googleServices = (p: Place) => (p.services?.length ? p.services : (p.categories ?? []));
  const servicesOf = (p: Place) => (selected.length === 1 && servicesText !== null ? servicesText.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean) : googleServices(p));

  // One repository at a time: each is a git push of the whole template.
  const create = async () => {
    setStep(3);
    const names = new Map<string, number>();
    const queue = selected.map((p) => {
      const base = repoName(p.title);
      const n = (names.get(base) ?? 0) + 1;
      names.set(base, n);
      return { p, name: n > 1 ? `${base}-${n}` : base };
    });
    setMade(Object.fromEntries(queue.map(({ p, name }) => [p.id, { state: "waiting", name }])));
    for (const { p, name } of queue) {
      setMade((m) => ({ ...m, [p.id]: { ...m[p.id], state: "creating" } }));
      try {
        const site = await api("/api/templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ template, owner, name, preview: false, settings: placeSettings(p, p.country || city?.country || ""), business: { ...p, services: servicesOf(p) }, i18n, geoPages: geoPages ? { country: geoCountry, areaType: geoAreaType, ...(geoParent.trim() ? { parent: geoParent.trim() } : {}), places: splitPlaces(geoPlaces) } : false }),
        });
        setMade((m) => ({ ...m, [p.id]: { ...m[p.id], state: "done", url: `/${site.owner}/${site.repo}/${encodeURIComponent(site.branch)}`, notes: site.notes } }));
      } catch (e: any) {
        setMade((m) => ({ ...m, [p.id]: { ...m[p.id], state: "failed", error: e.message } }));
      }
    }
  };
  const finished = Object.values(made).length > 0 && Object.values(made).every((m) => m.state === "done" || m.state === "failed");

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label={t("maps.steps")}>
        {STEPS.map((key, i) => (
          <li key={key} className="flex items-center gap-2" aria-current={i === step ? "step" : undefined}>
            <span className={`flex size-6 items-center justify-center rounded-full border text-xs font-medium ${i < step ? "bg-primary border-primary text-primary-foreground" : i === step ? "border-primary text-primary" : "text-muted-foreground"}`}>
              {i < step ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={i === step ? "font-medium" : "text-muted-foreground"}>{t(key)}</span>
            {i < STEPS.length - 1 && <span className="bg-border mx-1 h-px w-6" />}
          </li>
        ))}
      </ol>

      {error && <p role="alert" className="border-destructive/40 text-destructive rounded-lg border p-3 text-sm">{error}</p>}

      {step === 0 && (
        <div className={tabList + " w-fit"}>
          <button type="button" data-state={mode === "search" ? "active" : undefined} className={tabTrigger} onClick={() => setMode("search")} disabled={Boolean(job)}>{t("maps.tabFind")}</button>
          <button type="button" data-state={mode === "link" ? "active" : undefined} className={tabTrigger} onClick={() => setMode("link")} disabled={Boolean(job)}>{t("maps.tabLink")}</button>
        </div>
      )}

      {step === 0 && mode === "link" && (
        <form onSubmit={searchLink} className="grid max-w-xl gap-4">
          <label className="grid gap-1.5 text-sm font-medium">
            {t("maps.linkLabel")}
            <input className={inputClass + " h-9"} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://share.google/… or https://maps.app.goo.gl/…" required disabled={Boolean(job)} />
            <span className="text-muted-foreground text-xs font-normal">{t("maps.linkHelp")}</span>
          </label>
          {job ? (
            <div className="grid gap-2 rounded-lg border p-3 text-sm">
              <div className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> {t("maps.reading")}<span className="text-muted-foreground ml-auto tabular-nums">{job.percent}%</span></div>
              <div className="bg-muted h-1.5 overflow-hidden rounded-full"><div className="bg-primary h-full transition-all" style={{ width: `${Math.max(job.percent, 3)}%` }} /></div>
            </div>
          ) : (
            <button type="submit" className={button("primary") + " w-fit"} disabled={!link.trim()}>
              <Search /> {t("maps.findBusiness")}
            </button>
          )}
        </form>
      )}

      {step === 0 && mode === "search" && (
        <form onSubmit={search} className="grid max-w-xl gap-4">
          <label className="grid gap-1.5 text-sm font-medium">
            {t("maps.what")}
            <input className={inputClass + " h-9"} value={what} onChange={(e) => setWhat(e.target.value)} placeholder={t("maps.whatPlaceholder")} required disabled={Boolean(job)} />
          </label>
          <div className="relative grid gap-1.5 text-sm font-medium">
            <label htmlFor="maps-where">{t("maps.where")}</label>
            <input id="maps-where" className={inputClass + " h-9"} value={where} onChange={(e) => (setWhere(e.target.value), setCity(null))} placeholder="Kadıköy, Istanbul" autoComplete="off" required disabled={Boolean(job)} />
            {cities.length > 0 && (
              <ul className="bg-popover absolute top-full z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border p-1 shadow-md" role="listbox">
                {cities.map((c) => (
                  <li key={`${c.label}${c.lat}`}>
                    <button type="button" className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left font-normal" onClick={() => (setCity(c), setWhere(c.label), setCities([]))}>
                      <MapPin className="text-muted-foreground size-4" /> {c.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="grid gap-1.5 text-sm font-medium">
            {t("maps.howMany")}
            <div className={tabList}>
              {SIZES.map((s) => (
                <button key={s.depth} type="button" data-state={depth === s.depth ? "active" : undefined} className={tabTrigger} onClick={() => setDepth(s.depth)} disabled={Boolean(job)}>
                  {t("maps.about", { n: s.n })}
                </button>
              ))}
            </div>
          </div>
          {job ? (
            <div className="grid gap-2 rounded-lg border p-3 text-sm">
              <div className="flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" /> {t("maps.searching")} {job.places > 0 && t("maps.found", { n: job.places })}
                <span className="text-muted-foreground ml-auto tabular-nums">{job.percent}%</span>
              </div>
              <div className="bg-muted h-1.5 overflow-hidden rounded-full"><div className="bg-primary h-full transition-all" style={{ width: `${Math.max(job.percent, 3)}%` }} /></div>
            </div>
          ) : (
            <button type="submit" className={button("primary") + " w-fit"} disabled={!city || !what.trim()}>
              <Search /> {t("maps.searchMaps")}
            </button>
          )}
          {!city && where.trim().length > 1 && cities.length === 0 && <p className="text-muted-foreground text-xs">{t("maps.pickCity")}</p>}
        </form>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className={tabList}>
              {([["none", t("maps.noWebsite")], ["has", t("maps.hasWebsite")], ["all", t("maps.all")]] as const).map(([id, label]) => (
                <button key={id} type="button" data-state={filter === id ? "active" : undefined} className={tabTrigger} onClick={() => setFilter(id)}>
                  {label} <span className="text-muted-foreground tabular-nums">{counts[id]}</span>
                </button>
              ))}
            </div>
            <span className="text-muted-foreground ml-auto text-sm">{t("maps.selected", { n: selected.length })}</span>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
                <tr>
                  <th className="w-10 p-3"><input type="checkbox" aria-label={t("maps.selectAll")} checked={allShown} onChange={(e) => toggle(shown.map((p) => p.id), e.target.checked)} className="accent-primary size-4" /></th>
                  <th className="p-3 font-medium">{t("maps.business")}</th>
                  <th className="p-3 font-medium">{t("maps.rating")}</th>
                  <th className="p-3 font-medium">{t("maps.phone")}</th>
                  <th className="p-3 font-medium">{t("maps.website")}</th>
                  <th className="p-3 font-medium">{t("maps.address")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/30 cursor-pointer" onClick={() => toggle([p.id], !picked.has(p.id))}>
                    <td className="p-3"><input type="checkbox" aria-label={t("maps.select", { name: p.title })} checked={picked.has(p.id)} onChange={() => {}} className="accent-primary size-4" /></td>
                    <td className="p-3">
                      <a href={p.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="font-medium hover:underline">{p.title}</a>
                      <p className="text-muted-foreground text-xs">{p.category}</p>
                    </td>
                    <td className="p-3 whitespace-nowrap">{p.rating ? <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-amber-400 text-amber-400" /> {p.rating} <span className="text-muted-foreground">({p.reviews || 0})</span></span> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="p-3 whitespace-nowrap">{p.phone || <span className="text-muted-foreground">—</span>}</td>
                    <td className="p-3 whitespace-nowrap">
                      {p.website ? (
                        <a href={p.website} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-muted-foreground inline-flex items-center gap-1 hover:underline"><Globe className="size-3.5" /> {host(p.website)}</a>
                      ) : (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 text-xs text-amber-700 dark:text-amber-300">{t("maps.noWebsite")}</span>
                      )}
                    </td>
                    <td className="text-muted-foreground max-w-64 truncate p-3" title={p.address}>{p.address}</td>
                  </tr>
                ))}
                {shown.length === 0 && <tr><td colSpan={6} className="text-muted-foreground p-6 text-center">{t("maps.empty")}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2">
            <button type="button" className={button("outline")} onClick={() => (setStep(0), setPlaces([]))}>{t("maps.newSearch")}</button>
            <button type="button" className={button("primary") + " ml-auto"} disabled={!selected.length} onClick={() => setStep(2)}>{t("maps.nextTemplate", { n: selected.length })}</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="grid max-w-2xl gap-6">
          {selected.length === 1 && (
            <label className="grid gap-1.5 text-sm font-medium">
              {t("maps.services")}
              <textarea
                className={inputClass + " min-h-20 py-2"}
                value={servicesText ?? (only?.services?.length ? googleServices(only).join(", ") : "")}
                onChange={(e) => setServicesText(e.target.value)}
                placeholder={t("maps.servicesPlaceholder")}
              />
              <span className="text-muted-foreground text-xs font-normal">
                {t("maps.servicesWritten")}{" "}
                {selected[0].services?.length ? t("maps.fromGoogle") : t("maps.noGoogleList")}
              </span>
              {!selected[0].services?.length && (suggested?.busy || !!suggested?.list.length) && (
                <span className="flex flex-wrap items-center gap-1.5 pt-1">
                  {suggested.busy && <Loader2 className="size-4 animate-spin" />}
                  {suggested.list.map((x) => {
                    const now = (servicesText ?? "").split(/[\n,;]+/).map((y) => y.trim()).filter(Boolean);
                    const on = now.some((y) => y.toLowerCase() === x.toLowerCase());
                    return (
                      <button
                        key={x}
                        type="button"
                        aria-pressed={on}
                        className={button(on ? "primary" : "outline", "sm")}
                        onClick={() => setServicesText((on ? now.filter((y) => y.toLowerCase() !== x.toLowerCase()) : [...now, x]).join(", "))}
                      >
                        {x}
                      </button>
                    );
                  })}
                </span>
              )}
            </label>
          )}
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">{t("maps.template")}</legend>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {templates.map((t) => (
                <label key={t.id} className="has-[:checked]:border-primary has-[:checked]:ring-primary has-[:focus-visible]:ring-ring/50 hover:bg-muted cursor-pointer overflow-hidden rounded-md border transition-colors has-[:checked]:ring-1 has-[:focus-visible]:ring-3">
                  <input type="radio" name="maps-template" value={t.id} checked={template === t.id} onChange={() => setTemplate(t.id)} className="sr-only" />
                  {t.thumbnail ? (
                    <img src={t.thumbnail} alt="" className="aspect-video w-full object-cover object-top" />
                  ) : (
                    <div className="bg-muted flex aspect-video items-center justify-center"><LayoutTemplate className="text-muted-foreground size-8" /></div>
                  )}
                  <div className="flex items-center gap-2 border-t px-3 py-2 text-sm">
                    <span className={`flex size-4 shrink-0 items-center justify-center rounded-full border ${template === t.id ? "border-primary bg-primary" : ""}`}>
                      {template === t.id && <span className="bg-primary-foreground size-1.5 rounded-full" />}
                    </span>
                    <span className="truncate font-medium">{t.name}</span>
                  </div>
                </label>
              ))}
            </div>
          </fieldset>

          {/* Same layout as the template dialog on the home page and Configure site → Languages. */}
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-medium">{t("home.languages")}</legend>
            {i18nOn && (
              <div className="bg-muted/40 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm">
                <span className="bg-background rounded-md border px-2 py-0.5 font-mono text-xs uppercase">{def}</span>
                <span className="font-medium">{languageName(def)}</span>
                <span className="text-muted-foreground">{t("home.default")}</span>
                <span className="text-muted-foreground ml-auto font-mono text-xs">{prefix ? `/${def}/hello` : "/hello"}</span>
              </div>
            )}
            <label className="flex items-start gap-3 rounded-xl border p-4 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-current" checked={i18nOn} onChange={(e) => toggleI18n(e.target.checked)} />
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">{t("home.byLocale")}</span>
                <span className="text-muted-foreground text-xs">
                  {available
                    ? t("home.byLocaleMulti", { n: available.length })
                    : t("home.byLocaleSingle")}
                </span>
              </span>
            </label>
            {available && !i18nOn && def && (
              <div className="flex flex-col gap-1.5 text-sm font-medium">
                <label htmlFor="maps-language">{t("header.language")}</label>
                <Select id="maps-language" value={def} onChange={pickDefault} options={available.map((l) => ({ value: l, label: `${l} — ${languageName(l)}` }))} className="w-full" />
              </div>
            )}
            {i18nOn && (
              <div className="flex flex-col gap-4 rounded-xl border p-4">
                <div className="flex flex-col gap-1.5 text-sm font-medium">
                  <span id="maps-locales">{t("home.locales")}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {locales.map((l) => (
                      <span key={l} className="bg-muted inline-flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-xs">
                        {l} <span className="text-muted-foreground">{languageName(l)}</span>
                        {l !== def && (
                          <button type="button" className="hover:bg-background rounded-full p-0.5" aria-label={t("home.removeLocale", { l })} onClick={() => setLocales(locales.filter((c) => c !== l))}>
                            <X className="size-3" />
                          </button>
                        )}
                      </span>
                    ))}
                    <input
                      className={`${inputClass} h-7 w-32 text-xs`}
                      placeholder={t("home.addLocale")}
                      aria-labelledby="maps-locales"
                      list={available ? "maps-language-codes" : undefined}
                      value={localeInput}
                      onChange={(e) => setLocaleInput(e.target.value)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === ",") && (e.preventDefault(), addLocale())}
                      onBlur={addLocale}
                    />
                    {available && <datalist id="maps-language-codes">{available.map((c) => <option key={c} value={c} />)}</datalist>}
                  </div>
                  {localeError && <p className="text-destructive text-xs font-normal">{localeError}</p>}
                </div>
                <div className="flex flex-col gap-1.5 text-sm font-medium">
                  <label htmlFor="maps-default-locale">{t("home.defaultLocale")}</label>
                  <Select id="maps-default-locale" value={def} onChange={pickDefault} options={locales.map((l) => ({ value: l, label: `${l} — ${languageName(l)}` }))} className="w-full" />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-current" checked={prefix} onChange={(e) => setPrefix(e.target.checked)} /> {t("home.prefix")}
                </label>
              </div>
            )}
          </fieldset>

          {chosen?.geoPages && (
            <div className="grid gap-3 rounded-xl border p-4">
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-0.5 size-4 accent-current" checked={geoPages} onChange={(e) => setGeoPages(e.target.checked)} />
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{t("home.geoPages")}</span>
                  <span className="text-muted-foreground text-xs">{t("home.geoPagesHint")}</span>
                </span>
              </label>
              {geoPages && (
                <div className="grid gap-4 pt-1">
                  <div className="flex flex-col gap-1.5 text-sm font-medium">
                    <label htmlFor="maps-geo-country">{t("home.geoCountry")}</label>
                    <Select id="maps-geo-country" value={geoCountry} onChange={pickGeoCountry} options={COUNTRY_CODES.map((c) => ({ value: c, label: `${c} — ${regionName(c)}` }))} className="w-full" />
                  </div>
                  <div className="flex flex-col gap-1.5 text-sm font-medium">
                    <label htmlFor="maps-geo-area">{t("home.geoAreaType")}</label>
                    <Select id="maps-geo-area" value={geoAreaType} onChange={setGeoAreaType} options={geoLevels.map((l) => ({ value: l.key, label: t(l.labelKey as Key) }))} className="w-full" />
                  </div>
                  {geoParentKey && (
                    <div className="flex flex-col gap-1.5 text-sm font-medium">
                      <label htmlFor="maps-geo-parent">{t("home.geoParentFor", { area: t(geoParentKey as Key) })}</label>
                      <input id="maps-geo-parent" className={inputClass + " h-9"} value={geoParent} maxLength={80} onChange={(e) => setGeoParent(e.target.value)} />
                    </div>
                  )}
                  <div className="flex flex-col gap-1.5 text-sm font-medium">
                    <label htmlFor="maps-geo-places">{t("home.geoPlaces")}</label>
                    <textarea
                      id="maps-geo-places"
                      className={inputClass + " min-h-24 py-2"}
                      value={geoPlaces}
                      onChange={(e) => setGeoPlaces(e.target.value)}
                      placeholder={placeExamples(geoCountry, geoAreaType).join("\n")}
                    />
                    <span className="text-muted-foreground text-xs font-normal">
                      {t("home.geoPlacesHint")} {t("home.geoPlacesEmpty")}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5 text-sm font-medium">
            <label htmlFor="maps-owner">{t("maps.account")}</label>
            <Select id="maps-owner" value={owner} onChange={setOwner} options={accounts.map((a) => ({ value: a, label: a }))} className="w-full" />
          </div>
          <p className="text-muted-foreground text-sm">
            {t(selected.length === 1 ? "maps.createsOne" : "maps.createsMany", { n: selected.length })}
          </p>
          <div className="flex gap-2">
            <button type="button" className={button("outline")} onClick={() => setStep(1)}>{t("common.back")}</button>
            <button type="button" className={button("primary") + " ml-auto"} disabled={!template || !owner || !def} onClick={create}>
              {(() => {
                const sites = t(selected.length === 1 ? "maps.site" : "maps.sites", { n: selected.length });
                return available || i18n ? t("maps.createIn", { sites, langs: (i18n?.locales ?? [def]).map(languageName).join(", ") }) : t("maps.create", { sites });
              })()}
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="flex flex-col gap-3">
          <ul className="divide-y rounded-lg border">
            {selected.map((p) => {
              const m = made[p.id];
              return (
                <li key={p.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                  {m?.state === "done" ? <Check className="size-4 text-emerald-600" /> : m?.state === "failed" ? <X className="text-destructive size-4" /> : m?.state === "creating" ? <Loader2 className="size-4 animate-spin" /> : <span className="bg-muted size-4 rounded-full" />}
                  <span className="min-w-0 truncate font-medium">{p.title}</span>
                  <span className="text-muted-foreground truncate text-xs">{owner}/{m?.name}</span>
                  {m?.state === "creating" && <span className="text-muted-foreground text-xs">{t("maps.writing")}</span>}
                  {m?.error && <span className="text-destructive truncate text-xs" title={m.error}>{m.error}</span>}
                  {m?.notes?.length ? <span className="truncate text-xs text-amber-700 dark:text-amber-300" title={m.notes.join("\n")}>{t("maps.kept")}</span> : null}
                  {m?.url && <a href={m.url} className={button("ghost", "sm") + " ml-auto"}><ExternalLink /> {t("websites.open")}</a>}
                </li>
              );
            })}
          </ul>
          {finished && <a href="/" className={button("primary") + " w-fit"}>{t("maps.backToWorkspace")}</a>}
        </div>
      )}
    </div>
  );
}
