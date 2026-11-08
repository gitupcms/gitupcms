import { useEffect, useMemo, useState } from "react";
import { Check, ExternalLink, Globe, Loader2, MapPin, Search, Star, X } from "lucide-react";
import { button, inputClass, tabList, tabTrigger } from "@/components/ui/island";
import { placeRepoName as repoName, placeSettings, type Place } from "@/lib/place";

type City = { label: string; lat: string; lon: string; country: string };
type Template = { id: string; name: string; lang: string | null; languages: string[] | null };
type Made = { state: "waiting" | "creating" | "done" | "failed"; name: string; url?: string; error?: string };

const STEPS = ["Search", "Choose businesses", "Template", "Create sites"];
const SIZES = [
  { depth: 1, label: "About 20" },
  { depth: 2, label: "About 40" },
  { depth: 3, label: "About 60" },
  { depth: 5, label: "About 100" },
];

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
  const [job, setJob] = useState<{ id: string; percent: number; places: number } | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<"all" | "none" | "has">("none");
  const [template, setTemplate] = useState(templates[0]?.id ?? "");
  const [owner, setOwner] = useState(accounts[0] ?? "");
  const [lang, setLang] = useState("");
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
        // Businesses without a website are the ones that need a site.
        setPicked(new Set(r.places.filter((p: Place) => !p.website).map((p: Place) => p.id)));
        setStep(1);
      } catch (e: any) {
        setJob(null);
        setError(e.message);
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [job]);

  const chosen = templates.find((t) => t.id === template);
  const languages = chosen?.languages ?? (chosen?.lang ? [chosen.lang] : []);
  useEffect(() => setLang(languages.includes(city?.country.toLowerCase() ?? "") ? city!.country.toLowerCase() : (chosen?.lang ?? languages[0] ?? "")), [template, city]);

  const counts = { all: places.length, none: places.filter((p) => !p.website).length, has: places.filter((p) => p.website).length };
  const shown = useMemo(() => places.filter((p) => (filter === "all" ? true : filter === "none" ? !p.website : Boolean(p.website))), [places, filter]);
  const selected = places.filter((p) => picked.has(p.id));
  const allShown = shown.length > 0 && shown.every((p) => picked.has(p.id));
  const toggle = (ids: string[], on: boolean) => setPicked((s) => new Set(on ? [...s, ...ids] : [...s].filter((id) => !ids.includes(id))));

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
          body: JSON.stringify({ template, owner, name, preview: false, settings: placeSettings(p, city!.country), i18n: lang && languages.length > 1 ? { locales: [lang], defaultLocale: lang } : null }),
        });
        setMade((m) => ({ ...m, [p.id]: { ...m[p.id], state: "done", url: `/${site.owner}/${site.repo}/${encodeURIComponent(site.branch)}` } }));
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
        <div className="grid max-w-xl gap-4">
          <label className="grid gap-1.5 text-sm font-medium">
            Template
            <select className={inputClass + " h-9"} value={template} onChange={(e) => setTemplate(e.target.value)}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          {languages.length > 1 && (
            <label className="grid gap-1.5 text-sm font-medium">
              Language of the sites
              <select className={inputClass + " h-9"} value={lang} onChange={(e) => setLang(e.target.value)}>
                {languages.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </label>
          )}
          <label className="grid gap-1.5 text-sm font-medium">
            GitHub account
            <select className={inputClass + " h-9"} value={owner} onChange={(e) => setOwner(e.target.value)}>
              {accounts.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <p className="text-muted-foreground text-sm">
            Creates {selected.length} public {selected.length === 1 ? "repository" : "repositories"} from the template, each with the business's name, phone, WhatsApp, address and Google reviews link. They join this workspace as client sites.
          </p>
          <div className="flex gap-2">
            <button type="button" className={button("outline")} onClick={() => setStep(1)}>Back</button>
            <button type="button" className={button("primary") + " ml-auto"} disabled={!template || !owner} onClick={create}>Create {selected.length} {selected.length === 1 ? "site" : "sites"}</button>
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
                  {m?.error && <span className="text-destructive truncate text-xs" title={m.error}>{m.error}</span>}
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
