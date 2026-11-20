import { useEffect, useMemo, useState } from "react";
import { Check, ExternalLink, Globe, LayoutTemplate, Loader2, MapPin, Search, Star, X } from "lucide-react";
import { button, inputClass, tabList, tabTrigger } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";
import { placeRepoName as repoName, placeSettings, type Place } from "@/lib/place";

type City = { label: string; lat: string; lon: string; country: string };
type Template = { id: string; name: string; thumbnail: string | null; lang: string | null; languages: string[] | null };
type Made = { state: "waiting" | "creating" | "done" | "failed"; name: string; url?: string; error?: string; notes?: string[] };

const STEPS = ["Search", "Choose businesses", "Template", "Create sites"];
const SIZES = [
  { depth: 1, label: "About 20" },
  { depth: 2, label: "About 40" },
  { depth: 3, label: "About 60" },
  { depth: 5, label: "About 100" },
];

// Same checks as the template dialog on the home page (and checkLocale() in src/lib/i18nkit.ts).
const LOCALE = /^[a-z]{2}(-([a-z]{4}|[a-z]{2}|\d{3}))?$/;
const MISTAKES: Record<string, string> = { jp: "ja", cn: "zh-cn", eng: "en", ger: "de", gr: "el", dk: "da", cz: "cs", ua: "uk", "en-uk": "en-gb" };
const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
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
  const body = await res.json().catch(() => ({ error: "Unexpected response." }));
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
        if (r.status === "failed") throw new Error(r.error || "The search failed.");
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
  }, [template, city, step === 2]);
  const pickDefault = (v: string) => (setDef(v), i18nOn || setLocales([v]));
  const toggleI18n = (on: boolean) => (setI18nOn(on), on || setLocales([def]));
  const addLocale = () => {
    const code = localeInput.trim().toLowerCase().replace(/_/g, "-").replace(/,$/, "");
    if (!code) return;
    const problem = MISTAKES[code]
      ? `"${code}" is not a language code. Use "${MISTAKES[code]}".`
      : !LOCALE.test(code)
        ? "Use a language code like de, pt-br or zh-hant."
        : available && !available.includes(code)
          ? `This template has no content in "${code}". Pick one of: ${available.join(", ")}.`
          : "";
    setLocaleError(problem);
    if (problem) return;
    if (!locales.includes(code)) setLocales([...locales, code]);
    setLocaleInput("");
  };
  // As on the home page: null leaves a single-language template as it is; a multilingual one keeps only the picked language(s).
  const i18n = !available && (!i18nOn || locales.length < 2) ? null : { locales: i18nOn ? locales : [def], defaultLocale: def, prefixDefaultLocale: i18nOn && prefix };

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
          body: JSON.stringify({ template, owner, name, preview: false, settings: placeSettings(p, p.country || city?.country || ""), business: { ...p, services: servicesOf(p) }, i18n }),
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
      <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label="Steps">
        {STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-2" aria-current={i === step ? "step" : undefined}>
            <span className={`flex size-6 items-center justify-center rounded-full border text-xs font-medium ${i < step ? "bg-primary border-primary text-primary-foreground" : i === step ? "border-primary text-primary" : "text-muted-foreground"}`}>
              {i < step ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={i === step ? "font-medium" : "text-muted-foreground"}>{label}</span>
            {i < STEPS.length - 1 && <span className="bg-border mx-1 h-px w-6" />}
          </li>
        ))}
      </ol>

      {error && <p role="alert" className="border-destructive/40 text-destructive rounded-lg border p-3 text-sm">{error}</p>}

      {step === 0 && (
        <div className={tabList + " w-fit"}>
          <button type="button" data-state={mode === "search" ? "active" : undefined} className={tabTrigger} onClick={() => setMode("search")} disabled={Boolean(job)}>Find businesses</button>
          <button type="button" data-state={mode === "link" ? "active" : undefined} className={tabTrigger} onClick={() => setMode("link")} disabled={Boolean(job)}>From a Maps link</button>
        </div>
      )}

      {step === 0 && mode === "link" && (
        <form onSubmit={searchLink} className="grid max-w-xl gap-4">
          <label className="grid gap-1.5 text-sm font-medium">
            Google Maps link
            <input className={inputClass + " h-9"} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://share.google/… or https://maps.app.goo.gl/…" required disabled={Boolean(job)} />
            <span className="text-muted-foreground text-xs font-normal">Open the business in Google Maps, press Share and paste the link. Its details, categories and reviews are read from Google Maps.</span>
          </label>
          {job ? (
            <div className="grid gap-2 rounded-lg border p-3 text-sm">
              <div className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Reading the business from Google Maps…<span className="text-muted-foreground ml-auto tabular-nums">{job.percent}%</span></div>
              <div className="bg-muted h-1.5 overflow-hidden rounded-full"><div className="bg-primary h-full transition-all" style={{ width: `${Math.max(job.percent, 3)}%` }} /></div>
            </div>
          ) : (
            <button type="submit" className={button("primary") + " w-fit"} disabled={!link.trim()}>
              <Search /> Find the business
            </button>
          )}
        </form>
      )}

      {step === 0 && mode === "search" && (
        <form onSubmit={search} className="grid max-w-xl gap-4">
          <label className="grid gap-1.5 text-sm font-medium">
            What
            <input className={inputClass + " h-9"} value={what} onChange={(e) => setWhat(e.target.value)} placeholder="Dentists, roofers, cafés…" required disabled={Boolean(job)} />
          </label>
          <div className="relative grid gap-1.5 text-sm font-medium">
            <label htmlFor="maps-where">Where</label>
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
            How many businesses
            <div className={tabList}>
              {SIZES.map((s) => (
                <button key={s.depth} type="button" data-state={depth === s.depth ? "active" : undefined} className={tabTrigger} onClick={() => setDepth(s.depth)} disabled={Boolean(job)}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          {job ? (
            <div className="grid gap-2 rounded-lg border p-3 text-sm">
              <div className="flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" /> Searching Google Maps… {job.places > 0 && `${job.places} found`}
                <span className="text-muted-foreground ml-auto tabular-nums">{job.percent}%</span>
              </div>
              <div className="bg-muted h-1.5 overflow-hidden rounded-full"><div className="bg-primary h-full transition-all" style={{ width: `${Math.max(job.percent, 3)}%` }} /></div>
            </div>
          ) : (
            <button type="submit" className={button("primary") + " w-fit"} disabled={!city || !what.trim()}>
              <Search /> Search Google Maps
            </button>
          )}
          {!city && where.trim().length > 1 && cities.length === 0 && <p className="text-muted-foreground text-xs">Pick a city from the list.</p>}
        </form>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className={tabList}>
              {([["none", "No website"], ["has", "Has a website"], ["all", "All"]] as const).map(([id, label]) => (
                <button key={id} type="button" data-state={filter === id ? "active" : undefined} className={tabTrigger} onClick={() => setFilter(id)}>
                  {label} <span className="text-muted-foreground tabular-nums">{counts[id]}</span>
                </button>
              ))}
            </div>
            <span className="text-muted-foreground ml-auto text-sm">{selected.length} selected</span>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
                <tr>
                  <th className="w-10 p-3"><input type="checkbox" aria-label="Select all shown" checked={allShown} onChange={(e) => toggle(shown.map((p) => p.id), e.target.checked)} className="accent-primary size-4" /></th>
                  <th className="p-3 font-medium">Business</th>
                  <th className="p-3 font-medium">Rating</th>
                  <th className="p-3 font-medium">Phone</th>
                  <th className="p-3 font-medium">Website</th>
                  <th className="p-3 font-medium">Address</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/30 cursor-pointer" onClick={() => toggle([p.id], !picked.has(p.id))}>
                    <td className="p-3"><input type="checkbox" aria-label={`Select ${p.title}`} checked={picked.has(p.id)} onChange={() => {}} className="accent-primary size-4" /></td>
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
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 text-xs text-amber-700 dark:text-amber-300">No website</span>
                      )}
                    </td>
                    <td className="text-muted-foreground max-w-64 truncate p-3" title={p.address}>{p.address}</td>
                  </tr>
                ))}
                {shown.length === 0 && <tr><td colSpan={6} className="text-muted-foreground p-6 text-center">Nothing in this list.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2">
            <button type="button" className={button("outline")} onClick={() => (setStep(0), setPlaces([]))}>New search</button>
            <button type="button" className={button("primary") + " ml-auto"} disabled={!selected.length} onClick={() => setStep(2)}>Next: pick a template ({selected.length})</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="grid max-w-2xl gap-6">
          {selected.length === 1 && (
            <label className="grid gap-1.5 text-sm font-medium">
              Services
              <textarea
                className={inputClass + " min-h-20 py-2"}
                value={servicesText ?? (only?.services?.length ? googleServices(only).join(", ") : "")}
                onChange={(e) => setServicesText(e.target.value)}
                placeholder="Boiler installation, thermostat fitting, gas pipework…"
              />
              <span className="text-muted-foreground text-xs font-normal">
                The site's service pages are written from these.{" "}
                {selected[0].services?.length ? "From Google's Services list." : "Google has no Services list for this business: pick from the suggestions below or type your own, separated by commas."}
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
            <legend className="mb-2 text-sm font-medium">Template</legend>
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
            <legend className="mb-2 text-sm font-medium">Languages</legend>
            {i18nOn && (
              <div className="bg-muted/40 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm">
                <span className="bg-background rounded-md border px-2 py-0.5 font-mono text-xs uppercase">{def}</span>
                <span className="font-medium">{languageName(def)}</span>
                <span className="text-muted-foreground">default</span>
                <span className="text-muted-foreground ml-auto font-mono text-xs">{prefix ? `/${def}/hello` : "/hello"}</span>
              </div>
            )}
            <label className="flex items-start gap-3 rounded-xl border p-4 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-current" checked={i18nOn} onChange={(e) => toggleI18n(e.target.checked)} />
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">Manage content by locale</span>
                <span className="text-muted-foreground text-xs">
                  {available
                    ? `Keeps several of the template's ${available.length} languages, with a language switcher and hreflang tags.`
                    : "Turns on Astro's i18n routing, with a language switcher and hreflang tags. Pages not translated yet fall back to the default locale."}
                </span>
              </span>
            </label>
            {available && !i18nOn && def && (
              <div className="flex flex-col gap-1.5 text-sm font-medium">
                <label htmlFor="maps-language">Language</label>
                <Select id="maps-language" value={def} onChange={pickDefault} options={available.map((l) => ({ value: l, label: `${l} — ${languageName(l)}` }))} className="w-full" />
              </div>
            )}
            {i18nOn && (
              <div className="flex flex-col gap-4 rounded-xl border p-4">
                <div className="flex flex-col gap-1.5 text-sm font-medium">
                  <span id="maps-locales">Locales</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {locales.map((l) => (
                      <span key={l} className="bg-muted inline-flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-xs">
                        {l} <span className="text-muted-foreground">{languageName(l)}</span>
                        {l !== def && (
                          <button type="button" className="hover:bg-background rounded-full p-0.5" aria-label={`Remove ${l}`} onClick={() => setLocales(locales.filter((c) => c !== l))}>
                            <X className="size-3" />
                          </button>
                        )}
                      </span>
                    ))}
                    <input
                      className={`${inputClass} h-7 w-32 text-xs`}
                      placeholder="Add, e.g. de"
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
                  <label htmlFor="maps-default-locale">Default locale</label>
                  <Select id="maps-default-locale" value={def} onChange={pickDefault} options={locales.map((l) => ({ value: l, label: `${l} — ${languageName(l)}` }))} className="w-full" />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-current" checked={prefix} onChange={(e) => setPrefix(e.target.checked)} /> Include the default locale in the path
                </label>
              </div>
            )}
          </fieldset>

          <div className="flex flex-col gap-1.5 text-sm font-medium">
            <label htmlFor="maps-owner">GitHub account</label>
            <Select id="maps-owner" value={owner} onChange={setOwner} options={accounts.map((a) => ({ value: a, label: a }))} className="w-full" />
          </div>
          <p className="text-muted-foreground text-sm">
            Creates {selected.length} public {selected.length === 1 ? "repository" : "repositories"} from the template, each with the business's name, phone, WhatsApp, address and Google rating. AI rewrites the template's texts, services and blog posts for the business's field, and its Google reviews become the testimonials. Each site takes a minute or two. They join this workspace as client sites.
          </p>
          <div className="flex gap-2">
            <button type="button" className={button("outline")} onClick={() => setStep(1)}>Back</button>
            <button type="button" className={button("primary") + " ml-auto"} disabled={!template || !owner || !def} onClick={create}>
              Create {selected.length} {selected.length === 1 ? "site" : "sites"}{available || i18n ? ` in ${(i18n?.locales ?? [def]).map(languageName).join(", ")}` : ""}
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
                  {m?.state === "creating" && <span className="text-muted-foreground text-xs">Writing the texts…</span>}
                  {m?.error && <span className="text-destructive truncate text-xs" title={m.error}>{m.error}</span>}
                  {m?.notes?.length ? <span className="truncate text-xs text-amber-700 dark:text-amber-300" title={m.notes.join("\n")}>Some texts kept from the template</span> : null}
                  {m?.url && <a href={m.url} className={button("ghost", "sm") + " ml-auto"}><ExternalLink /> Open</a>}
                </li>
              );
            })}
          </ul>
          {finished && <a href="/" className={button("primary") + " w-fit"}>Back to the workspace</a>}
        </div>
      )}
    </div>
  );
}
