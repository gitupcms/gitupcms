import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Check, ExternalLink, Globe, LayoutTemplate, Link, Loader2, MapPin, Plus, Star, Trash2, UserPlus, X } from "lucide-react";
import { button, inputClass, tabList, tabTrigger } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";
import ClarifyingQuestions from "@/components/app/ClarifyingQuestions";
import { limitQuestion, primaryOf, selectedValues, splitList, type ClarifyingQuestion, type QuestionAnswer } from "@/lib/questionnaire";
import { COUNTRY_CODES, MAX_PLACES, countryCode, countryForLocale, defaultAreaType, geoPagesBody, levelsFor, placeExamples, splitPlaces } from "@/lib/areas";
import { t, type Key } from "@/lib/i18n-react";
import type { CreateStep } from "@/lib/createprogress";
import { manualPlace, placeRepoName as repoName, placeSettings, type Place } from "@/lib/place";
import { adminRegion, isOwn, OWN, useOwnBusiness, type OwnStage } from "@/components/app/useOwnBusiness";

type City = { label: string; lat: string; lon: string; country: string };
type Template = { id: string; name: string; thumbnail: string | null; lang: string | null; languages: string[] | null; geoPages: boolean; subServices: boolean };
type Made = { state: "waiting" | "creating" | "done" | "failed"; name: string; url?: string; error?: string; notes?: string[]; percent?: number; step?: CreateStep };
const STEP: Record<CreateStep, Key> = { repo: "maps.stepRepo", copy: "maps.stepCopy", writing: "maps.writing", upload: "maps.stepUpload" };
// maps: the Google Maps paths (scraper set up, Agency plan); without it the chat only builds your own business's site.
type Props = { templates: Template[]; accounts: string[]; workspace?: string | null; fromLink?: boolean; maps: boolean };
// geo: the location pages on one card, as in the /sites dialog (on or off, country, level, places). subs: every service's sub-services on one card.
type Stage = "start" | "choice" | OwnStage | "city" | "size" | "search" | "pick" | "services" | "template" | "subs" | "languages" | "geo" | "account" | "confirm" | "create";
type GeoState = { code: string; name: string };
const CARDS: Stage[] = ["ownField", "ownName", "city", "size", "services", "ownAbout", "ownPhone", "ownEmail", "ownAddress", "template", "subs", "languages", "geo", "account"];
const SIZES = [
  { depth: 1, n: 20 },
  { depth: 2, n: 40 },
  { depth: 3, n: 60 },
  { depth: 5, n: 100 },
];
// The option label is also the answer value: both sides call this at render, in the same language.
const sizeLabel = (s: { n: number }) => t("maps.about", { n: s.n });
// The links MapsWizard's "From a Maps link" tab takes.
const MAPS_LINK = /https?:\/\/(share\.google|maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.[a-z.]+\/maps)\S*/i;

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
const post = (url: string, body: unknown) => api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
// A country's states, or one state's cities, from /api/geo: one request per list per page load, as on /sites (v: bump with places.ts).
const geoCache = new Map<string, Promise<(GeoState | string)[]>>();
const geoList = (country: string, state?: string) => {
  const query = new URLSearchParams({ country, ...(state ? { state } : {}), v: "5" }).toString();
  if (!geoCache.has(query)) geoCache.set(query, api(`/api/geo?${query}`).catch((e) => (geoCache.delete(query), Promise.reject(e))));
  return geoCache.get(query)!;
};

/** Sites as a chat: your own business typed in, or Google Maps (a link or a kind of business), then question cards, then the sites. */
export default function MapsChat(props: Props) {
  // A new message or the X starts a fresh chat: remounting drops all of its state.
  const [run, setRun] = useState({ n: 0, first: "" });
  return <Chat key={run.n} {...props} first={run.first} restart={(first) => setRun((r) => ({ n: r.n + 1, first }))} />;
}

function Chat({ templates, accounts, workspace, fromLink, maps, first, restart }: Props & { first: string; restart: (first: string) => void }) {
  const [stage, setStage] = useState<Stage>("start");
  const [text, setText] = useState("");
  const [hint, setHint] = useState<"link" | "search" | null>(fromLink ? "link" : null);
  const [link, setLink] = useState<string | null>(null);
  // Your own business: typed into the business card, then the one-place path (services, template…) as for a Maps link.
  const [own, setOwn] = useState(false);
  const [where, setWhere] = useState("");
  const [cities, setCities] = useState<City[]>([]);
  const [city, setCity] = useState<City | null>(null);
  const [depth, setDepth] = useState(1);
  const [job, setJob] = useState<{ id: string; percent: number; places: number } | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<"all" | "none" | "has">("none");
  // The services of one chosen business; null keeps Google's list (else its categories).
  const [servicesText, setServicesText] = useState<string | null>(null);
  const [suggested, setSuggested] = useState<{ id: string; list: string[]; busy: boolean } | null>(null);
  const [template, setTemplate] = useState(templates[0]?.id ?? "");
  const [locales, setLocales] = useState<string[]>([]);
  const [def, setDef] = useState("");
  const [geoPages, setGeoPages] = useState(false);
  const [geoCountry, setGeoCountry] = useState("OTHER");
  const [geoAreaType, setGeoAreaType] = useState("city");
  const [geoParent, setGeoParent] = useState("");
  const [geoPlaces, setGeoPlaces] = useState("");
  // /api/geo lists by "TR" (its states) or "TR/34" (that state's cities): undefined while loading, null when it failed.
  const [geoLists, setGeoLists] = useState<Record<string, (GeoState | string)[] | null | undefined>>({});
  // The names picked in each list, and the states added on a city level (one country's at a time).
  const [geoPicks, setGeoPicks] = useState<Record<string, string[]>>({});
  const [geoGroups, setGeoGroups] = useState<{ country: string; codes: string[] } | null>(null);
  // Sub-services card: lists asked for on their own (services the "all" suggestions didn't cover), the picks per
  // service (none yet: all of its list), the owner's own additions, and what each group's add field holds.
  const [subFetched, setSubFetched] = useState<Record<string, string[]>>({});
  const [subBusy, setSubBusy] = useState(false);
  const [subPicks, setSubPicks] = useState<Record<string, string[]>>({});
  const [subExtra, setSubExtra] = useState<Record<string, string[]>>({});
  const [subDraft, setSubDraft] = useState<Record<string, string>>({});
  const [owner, setOwner] = useState(accounts[0] ?? "");
  const [made, setMade] = useState<Record<string, Made>>({});
  const [error, setError] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  // A message without a Maps link asks first: your own business's site, or a Maps search.
  const ask = maps && Boolean(first) && !link;
  // A typed-in business is written in the language the owner typed it in: the admin's.
  const adminLang = document.documentElement.lang || navigator.language.split("-")[0];
  // Every suggestion for your own business's cards in one AI call, asked for as soon as the message is there (the choice card too).
  const { business, ownTip, servicesTip: ownServicesTip, subsTip, ownQuestion, answerOwn: keepOwn } = useOwnBusiness({ first, enabled: own || ask, lang: adminLang });
  // The typed-in business is the one place of the link path; null until it has a name and what it does.
  const region = adminRegion();
  const ownPlace = manualPlace({ ...business, country: region === "OTHER" ? "" : region });
  const selected = own ? (ownPlace ? [ownPlace] : []) : places.filter((p) => picked.has(p.id));
  const only = selected.length === 1 ? selected[0] : null;
  const chosen = templates.find((t) => t.id === template);
  // A multilingual template offers its own languages only.
  const available = chosen?.languages ?? null;
  // Location pages: the country's own levels, its lists from /api/geo when it has them, else typed places.
  // The business's country, else the site's language (TR → TR, en → US…).
  const geoFound = countryCode(only?.country || city?.country || "") ?? countryForLocale(chosen?.lang ?? def);
  const geoLevels = levelsFor(geoCountry);
  const geoIndex = geoLevels.findIndex((l) => l.key === geoAreaType);
  const geoData = geoLevels[geoIndex]?.data;
  const geoParentKey = geoIndex > 0 ? geoLevels[geoIndex - 1].labelKey : null;
  const statesList = geoLists[geoCountry] as GeoState[] | null | undefined;
  const geoMode = geoCountry === "OTHER" || !geoData ? "text" : statesList === undefined ? "loading" : statesList?.length ? "list" : "text";
  // The state the business is in, by its address or searched city (İstanbul in "Kadıköy, İstanbul"), starts added.
  const businessAt = `${only?.address ?? ""} ${city?.label ?? ""}`.toLocaleLowerCase();
  const near = (name: string) => businessAt.includes(name.toLocaleLowerCase());
  const stateCodes = geoData !== "city" ? [] : geoGroups?.country === geoCountry ? geoGroups.codes : (statesList ?? []).filter((st) => near(st.name)).slice(0, 1).map((st) => st.code);
  const groups = stateCodes.map((code) => {
    const key = `${geoCountry}/${code}`;
    return { code, key, parent: statesList?.find((st) => st.code === code)?.name ?? code, list: geoLists[key] as string[] | null | undefined, names: geoPicks[key] ?? [] };
  });
  const geoWanted = geoPages && geoCountry !== "OTHER" && geoData ? [geoCountry, ...groups.map((g) => g.key)] : [];
  useEffect(() => {
    for (const key of geoWanted) {
      if (key in geoLists) continue;
      setGeoLists((l) => ({ ...l, [key]: undefined }));
      const [country, state] = key.split("/");
      geoList(country, state).then(
        (list) => {
          setGeoLists((l) => ({ ...l, [key]: list }));
          // A big list starts unchecked: the owner picks from it (as on /sites).
          const names = list.map((x) => (typeof x === "string" ? x : x.name));
          setGeoPicks((p) => (key in p ? p : { ...p, [key]: names.length <= MAX_PLACES ? names : [] }));
        },
        () => setGeoLists((l) => ({ ...l, [key]: null })),
      );
    }
  }, [geoWanted.join()]);
  const stateNames = (statesList ?? []).map((st) => st.name);
  const geoBody = geoPagesBody(geoCountry, geoAreaType, geoMode !== "list" ? splitPlaces(geoPlaces) : geoData === "state" ? (geoPicks[geoCountry] ?? []) : groups, geoMode === "text" && geoParentKey ? geoParent : "");
  const geoTotal = geoData === "state" ? stateNames.length : groups.reduce((n, g) => n + (g.list?.length ?? 0), 0);
  const geoBusy = geoMode === "loading" || (geoMode === "list" && groups.some((g) => g.list === undefined));
  const geoOver = geoMode === "list" && geoBody.places.length > MAX_PLACES;
  const geoReady = !geoPages || (!geoBusy && !geoOver && geoBody.places.length > 0);
  const geoFlow: Stage[] = chosen?.geoPages ? ["geo"] : [];
  // The template's service pages have sub-services (detected from its code): one card for one business's services.
  const subsFlow: Stage[] = chosen?.subServices && only ? ["subs"] : [];
  const found: Stage[] = own ? ["ownField", "ownName"] : [...(link ? [] : (["city", "size"] as Stage[])), "search", "pick"];
  const flow: Stage[] = [...(ask ? (["choice"] as Stage[]) : []), ...found, ...(only || own ? (["services"] as Stage[]) : []), ...(own ? (["ownAbout", "ownPhone", "ownEmail", "ownAddress"] as Stage[]) : []), "template", ...subsFlow, "languages", ...geoFlow, ...(accounts.length > 1 ? (["account"] as Stage[]) : []), "confirm", "create"];
  const at = flow.indexOf(stage);
  const cards = flow.filter((s) => CARDS.includes(s));
  const position = { index: Math.max(cards.indexOf(stage), 0), total: cards.length };
  const next = () => (setError(""), setStage(flow[at + 1]));
  const back = () => {
    let i = at - 1;
    while (flow[i] === "search") i--;
    setError("");
    if (i < 0) restart("");
    else setStage(flow[i]);
  };

  const startOwn = () => (setOwn(true), setError(""), setStage("ownField"));
  const begin = async (message: string) => {
    const url = message.match(MAPS_LINK)?.[0];
    if (!maps) return startOwn();
    if (!url) return setStage("choice");
    // One business by its Google Maps link; the browser's language and country say how Google lists it.
    setLink(url);
    setStage("search");
    try {
      const [lang, region] = navigator.language.toLowerCase().split("-");
      const { id } = await post("/api/maps/jobs", { link: url, lang, country: region });
      setJob({ id, percent: 0, places: 0 });
    } catch (e: any) {
      setError(e.message);
      setStage("start");
    }
  };
  useEffect(() => {
    if (first) begin(first);
  }, []);

  // The city card: cities as you type.
  useEffect(() => {
    if (stage !== "city" || where.trim().length < 2) return;
    const timer = setTimeout(() => api(`/api/maps/cities?q=${encodeURIComponent(where)}`).then(setCities, () => setCities([])), 250);
    return () => clearTimeout(timer);
  }, [where]);

  // While Google Maps is searched (as in MapsWizard).
  useEffect(() => {
    if (!job) return;
    const timer = setTimeout(async () => {
      try {
        const r = await api(`/api/maps/jobs/${job.id}`);
        if (r.status === "failed") throw new Error(r.error || t("maps.searchFailed"));
        if (r.status !== "ok") return setJob({ ...job, percent: r.progress?.percent ?? 0, places: r.progress?.places ?? 0 });
        setJob(null);
        setPlaces(r.places);
        if (link) {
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
        setStage("pick");
      } catch (e: any) {
        setJob(null);
        setError(e.message);
        setStage(link ? "start" : "size");
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [job]);

  // The language AI suggestions are written in: the business's country when it names a language (TR → tr), else the browser's.
  const country = (city?.country || only?.country || "").toLowerCase();
  const guessLang = own || only?.manual ? adminLang : country && languageName(country) !== country ? country : navigator.language.split("-")[0];
  // A Maps place's services are asked for when its card opens (your own business's come with the rest, below).
  const suggestFor = only?.id ?? "";
  useEffect(() => {
    if (own || stage !== "services" || !only || only.services?.length || suggested?.id === suggestFor) return;
    const id = suggestFor;
    setSuggested({ id, list: [], busy: true });
    post("/api/maps/services", { name: only.title, categories: only.categories, description: only.description, lang: guessLang }).then(
      (r) => setSuggested((c) => (c?.id === id ? { ...c, list: r.services ?? [], busy: false } : c)),
      () => setSuggested((c) => (c?.id === id ? { ...c, list: [], busy: false } : c)),
    );
  }, [stage, suggestFor]);

  const ownServices = servicesText !== null ? splitList(servicesText) : [];
  // The services card: your own business's from its pack, a Maps place's asked for on their own.
  const servicesTip = own ? ownServicesTip : { busy: Boolean(suggested?.busy), list: suggested?.list ?? [] };

  // Only the chat scrolls: scrollIntoView also scrolled the page when it had overflow, leaving the card at the top over empty space.
  useEffect(() => void scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }), [stage, job?.percent, made, suggested?.busy, error]);

  // The sites' language defaults to the searched city's country (TR → tr) when the template has it.
  const startLang = (t: Template | undefined) => {
    const c = selected[0]?.manual ? guessLang : (city?.country || selected[0]?.country || "").toLowerCase();
    return t?.languages?.includes(c) ? c : (t?.lang ?? t?.languages?.[0] ?? "en");
  };
  // As on the home page: null leaves a single-language template as it is; a multilingual one keeps only the picked language(s).
  const i18n = !available && locales.length < 2 ? null : { locales, defaultLocale: def, prefixDefaultLocale: false };
  const pickGeoCountry = (value: string) => (setGeoCountry(value), setGeoAreaType(defaultAreaType(value)), setGeoParent(""));
  // Picks keep the list's order; `names` turn on or off.
  const pickPlaces = (key: string, list: string[], names: string[], on: boolean) => setGeoPicks((p) => ({ ...p, [key]: list.filter((n) => (names.includes(n) ? on : (p[key] ?? []).includes(n))) }));
  // Switching on starts from the business's country.
  const toggleGeo = (on: boolean) => {
    setGeoPages(on);
    if (on) pickGeoCountry(geoFound);
  };

  // The owner's Services list when Google has one (a place found by its link), else its categories.
  const googleServices = (p: Place) => (p.services?.length ? p.services : (p.categories ?? []));
  const servicesOf = (p: Place) => (selected.length === 1 && servicesText !== null ? splitList(servicesText) : googleServices(p));

  // Sub-services: your own business's come with its first suggestions; the rest are asked for when the card opens.
  const subServices = subsFlow.length && only ? servicesOf(only) : [];
  const suggestedSubs = (service: string) => {
    const key = service.trim().toLowerCase();
    return (own ? Object.entries(subsTip.map).find(([name]) => name.trim().toLowerCase() === key)?.[1] : undefined) ?? subFetched[service] ?? [];
  };
  const subList = (service: string) => [...new Set([...suggestedSubs(service), ...(subExtra[service] ?? [])])];
  const subPicked = (service: string) => subPicks[service] ?? subList(service);
  const subsLoading = subBusy || (own && subsTip.busy);
  const subMissing = subServices.filter((s) => !(s in subFetched) && !(own && suggestedSubs(s).length));
  useEffect(() => {
    if (stage !== "subs" || subBusy || (own && subsTip.busy) || !only || !subMissing.length) return;
    const asked = subMissing;
    setSubBusy(true);
    post("/api/maps/services", { kind: "subServices", name: only.title, categories: only.categories, services: asked, description: only.description, lang: guessLang })
      .then(
        (r) => r.subServices ?? {},
        () => ({}),
      )
      .then((found: Record<string, string[]>) => {
        // Matched loosely: the AI may change a name's case. A service it skipped gets an empty list (asked once).
        const byKey = new Map(Object.entries(found).map(([name, list]) => [name.trim().toLowerCase(), list]));
        setSubFetched((f) => ({ ...f, ...Object.fromEntries(asked.map((s) => [s, byKey.get(s.trim().toLowerCase()) ?? []])) }));
        setSubBusy(false);
      });
  }, [stage, subMissing.join("\n"), subsTip.busy]);
  const pickSubs = (service: string, names: string[], on: boolean) =>
    setSubPicks((p) => ({ ...p, [service]: subList(service).filter((n) => (names.includes(n) ? on : subPicked(service).includes(n))) }));
  const addSub = (service: string) => {
    const added = splitList(subDraft[service] ?? "").filter((n) => !subList(service).includes(n));
    setSubDraft((d) => ({ ...d, [service]: "" }));
    if (!added.length) return;
    setSubExtra((e) => ({ ...e, [service]: [...(e[service] ?? []), ...added] }));
    // Your own additions start ticked.
    setSubPicks((p) => (service in p ? { ...p, [service]: [...p[service], ...added] } : p));
  };
  const subBody = subServices.length ? Object.fromEntries(subServices.map((s) => [s, subPicked(s)]).filter(([, list]) => list.length)) : undefined;

  const questions: Partial<Record<Stage, ClarifyingQuestion>> = {
    ...(isOwn(stage) ? { [stage]: ownQuestion(stage) } : {}),
    city: limitQuestion({
      question: t("maps.cityQ"),
      why: t("maps.cityWhy"),
      placeholder: t("maps.cityPlaceholder"),
      options: cities.map((c) => ({ label: c.label })),
      required: true,
    }),
    size: {
      question: t("maps.sizeQ"),
      why: t("maps.sizeWhy"),
      options: SIZES.map((s) => ({ label: sizeLabel(s), recommended: s.depth === 1, selected: s.depth === depth })),
      allow_custom: false,
    },
    services: only
      ? limitQuestion(
          only.services?.length
            ? {
                question: t("maps.servicesQ", { name: only.title }),
                why: only.manual ? t("maps.ownServicesListed") : t("maps.servicesFromGoogle"),
                options: only.services.map((s) => ({ label: s, selected: servicesText === null || splitList(servicesText).includes(s) })),
                allow_multiple: true,
              }
            : {
                question: t("maps.servicesQ", { name: only.title }),
                why: only.manual ? (servicesTip.busy ? t("maps.ownServicesFinding") : t("maps.ownServicesSuggest")) : servicesTip.busy ? t("maps.servicesFinding") : t("maps.servicesNone"),
                // What was answered stays on Back, your own additions too.
                options: [...new Set([...servicesTip.list, ...ownServices])].map((s) => ({ label: s, selected: ownServices.includes(s) })),
                allow_multiple: true,
              },
          30,
        )
      : undefined,
    template: limitQuestion(
      {
        question: t("maps.templateQ"),
        options: templates.map((tp) => ({
          label: tp.name,
          value: tp.id,
          thumbnail: tp.thumbnail,
          description: tp.languages ? t("maps.languageCount", { n: tp.languages.length }) : tp.lang ? languageName(tp.lang) : undefined,
          selected: tp.id === template,
        })),
        allow_custom: false,
        required: true,
      },
      templates.length,
    ),
    languages: limitQuestion(
      {
        question: t("maps.languagesQ"),
        why: t("maps.languagesWhy", { lang: languageName(startLang(chosen)) }) + (available ? " " + t("maps.defaultLangWhy") : ""),
        options: (available ?? [startLang(chosen)]).map((l) => ({ label: `${languageName(l)} (${l})`, value: l, selected: locales.includes(l), recommended: l === startLang(chosen) })),
        allow_multiple: true,
        allow_custom: false,
      },
      50,
    ),
    // Its fields are the card's own (geoFields below), as are the sub-services card's (subsFields).
    geo: { question: t("maps.geoQ"), allow_custom: false, required: true },
    subs: { question: t("maps.subsQ"), why: subsLoading ? t("maps.subsFinding") : t("maps.subsWhy"), allow_custom: false, required: true },
    account: limitQuestion(
      {
        question: t("maps.accountQ"),
        options: accounts.map((a) => ({ label: a, selected: a === owner })),
        allow_custom: false,
        required: true,
      },
      accounts.length,
    ),
  };

  const answerOwn = (s: OwnStage) => (a: QuestionAnswer) => {
    const value = keepOwn(s, a);
    if (value === null) return setError(t("maps.ownRequired"));
    // Another field: the services picked for the old one may not fit.
    if (s === "ownField" && value !== (business.field ?? "")) setServicesText(null);
    next();
  };
  const answered: Partial<Record<Stage, (a: QuestionAnswer) => void | Promise<void>>> = {
    ...(Object.fromEntries((Object.keys(OWN) as OwnStage[]).map((s) => [s, answerOwn(s)])) as Record<OwnStage, (a: QuestionAnswer) => void>),
    city: async (a) => {
      // Your own answer: its first match.
      const found = a.selected.length ? cities.find((c) => c.label === a.selected[0]) : (await api(`/api/maps/cities?q=${encodeURIComponent(a.custom.trim())}`).catch(() => []))[0];
      if (!found) return setError(t("maps.noCity"));
      setCity(found);
      next();
    },
    size: async (a) => {
      const d = SIZES.find((s) => sizeLabel(s) === a.selected[0])?.depth ?? 1;
      setDepth(d);
      setError("");
      setStage("search");
      try {
        const { id } = await post("/api/maps/jobs", { what: first, city, depth: d });
        setJob({ id, percent: 0, places: 0 });
      } catch (e: any) {
        setError(e.message);
        setStage("size");
      }
    },
    services: (a) => {
      const list = [...a.selected, ...splitList(a.custom)];
      setServicesText(list.length ? list.join(", ") : null);
      next();
    },
    template: (a) => {
      const id = selectedValues(questions.template!, a)[0] ?? template;
      const start = startLang(templates.find((t) => t.id === id));
      setTemplate(id);
      setLocales([start]);
      setDef(start);
      setGeoPages(false);
      next();
    },
    languages: (a) => {
      const picked = selectedValues(questions.languages!, a);
      const list = picked.length ? picked : [startLang(chosen)];
      setLocales(list);
      setDef(primaryOf(list, def));
      next();
    },
    geo: () => next(),
    subs: () => next(),
    account: (a) => (setOwner(a.selected[0] ?? owner), next()),
  };

  // One repository at a time: each is a git push of the whole template.
  const create = async () => {
    setStage("create");
    const names = new Map<string, number>();
    const queue = selected.map((p) => {
      const base = repoName(p.title);
      const n = (names.get(base) ?? 0) + 1;
      names.set(base, n);
      return { p, name: n > 1 ? `${base}-${n}` : base };
    });
    setMade(Object.fromEntries(queue.map(({ p, name }) => [p.id, { state: "waiting", name }])));
    for (const { p, name } of queue) {
      setMade((m) => ({ ...m, [p.id]: { ...m[p.id], state: "creating", percent: 0 } }));
      const progressId = crypto.randomUUID();
      // The POST stays open for minutes: its progress is asked for meanwhile.
      const timer = setInterval(() => {
        api(`/api/templates?progress=${progressId}`)
          .then((d: { percent: number; step: CreateStep } | null) => d && setMade((m) => (m[p.id]?.state === "creating" ? { ...m, [p.id]: { ...m[p.id], percent: d.percent, step: d.step } } : m)))
          .catch(() => {});
      }, 2000);
      try {
        const site = await post("/api/templates", { progressId, template, owner, name, preview: false, settings: placeSettings(p, p.country || city?.country || ""), business: { ...p, services: servicesOf(p), ...(subBody && { subServices: subBody }) }, i18n, geoPages: geoPages ? geoBody : false });
        setMade((m) => ({ ...m, [p.id]: { ...m[p.id], state: "done", url: `/${site.owner}/${site.repo}?to=editor`, notes: site.notes } }));
      } catch (e: any) {
        setMade((m) => ({ ...m, [p.id]: { ...m[p.id], state: "failed", error: e.message } }));
      } finally {
        clearInterval(timer);
      }
    }
  };
  const finished = Object.values(made).length > 0 && Object.values(made).every((m) => m.state === "done" || m.state === "failed");

  const counts = { all: places.length, none: places.filter((p) => !p.website).length, has: places.filter((p) => p.website).length };
  const shown = useMemo(() => places.filter((p) => (filter === "all" ? true : filter === "none" ? !p.website : Boolean(p.website))), [places, filter]);
  const allShown = shown.length > 0 && shown.every((p) => picked.has(p.id));
  const toggle = (ids: string[], on: boolean) => setPicked((s) => new Set(on ? [...s, ...ids] : [...s].filter((id) => !ids.includes(id))));
  const langs = (i18n?.locales ?? [def]).map((l) => (l === def && locales.length > 1 ? t("pages.defaultLang", { name: languageName(l) }) : languageName(l))).join(", ");
  const few = (list: string[]) => (list.length > 6 ? t("maps.namesMore", { names: list.slice(0, 6).join(", "), n: list.length - 6 }) : list.join(", "));
  const geoSummary = !geoPages
    ? t("maps.geoNo")
    : geoMode === "list" && geoData === "city"
      ? groups.filter((g) => g.names.length).map((g) => `${g.parent} — ${few(g.names)}`).join("; ")
      : (geoBody.parent ? `${geoBody.parent} — ` : "") + few(geoBody.places as string[]);
  const sites = t(selected.length === 1 ? "maps.site" : "maps.sites", { n: selected.length });
  const names = selected.length > 3 ? t("maps.namesMore", { names: selected.slice(0, 3).map((p) => p.title).join(", "), n: selected.length - 3 }) : selected.map((p) => p.title).join(", ");

  // What a finished step leaves in the chat: the assistant's line and your answer.
  const done: Partial<Record<Stage, [string | null, string | null]>> = {
    choice: [t("maps.choiceQ", { what: first }), own ? t("maps.choiceOwn") : t("maps.choiceMaps")],
    ...(Object.fromEntries((Object.keys(OWN) as OwnStage[]).map((s) => [s, [t(`maps.${s}Q` as Key), String(business[OWN[s].key] ?? "") || null]])) as Record<OwnStage, [string, string | null]>),
    city: [t("maps.cityQ"), city?.label ?? ""],
    size: [t("maps.sizeQ"), t("maps.about", { n: SIZES.find((s) => s.depth === depth)?.n ?? 20 })],
    search: [link ? (places.length === 1 ? t("maps.foundOne") : t("maps.foundResults", { n: places.length })) : t("maps.foundBusinesses", { n: places.length }), null],
    pick: [null, names],
    services: [t("maps.servicesShort"), servicesText ?? (only?.manual ? (only.services ?? []).join(", ") : t("maps.googleList"))],
    template: [t("maps.templateShort"), chosen?.name ?? ""],
    subs: [t("maps.subsShort"), subServices.map((s) => `${s}: ${subPicked(s).length ? few(subPicked(s)) : t("maps.subsNone")}`).join("\n")],
    languages: [t("maps.languagesShort"), langs],
    geo: [t("home.step.geo"), geoSummary],
    account: [t("maps.accountShort"), owner],
    confirm: [null, t("maps.create", { sites })],
  };

  const send = (message = text) => {
    if (!message.trim() || stage === "search" || stage === "create") return;
    restart(message.trim());
  };
  const placeholder = !maps ? t("maps.hintOwn") : hint === "link" ? t("maps.hintLink") : hint === "search" ? t("maps.hintSearch") : t("maps.hintDefault");
  const box = (large: boolean) => (
    <form
      onSubmit={(e) => (e.preventDefault(), send())}
      className={`bg-card focus-within:border-ring focus-within:ring-ring/50 flex items-end gap-2 border shadow-sm transition-[box-shadow] focus-within:ring-3 ${large ? "rounded-3xl p-3" : "rounded-2xl p-2"}`}
    >
      <textarea
        ref={composer}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), send())}
        rows={large ? 3 : 1}
        placeholder={stage === "start" ? placeholder : t("maps.startOver")}
        aria-label={t("maps.message")}
        disabled={stage === "search" || stage === "create"}
        className="placeholder:text-muted-foreground max-h-48 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-base outline-none md:text-sm"
      />
      <button type="submit" className={button("primary", "icon") + " rounded-full"} aria-label={stage === "start" ? t("maps.build") : t("maps.send")} disabled={!text.trim() || stage === "search" || stage === "create"}>
        <ArrowUp />
      </button>
    </form>
  );
  const alert = error && (
    <p role="alert" className="border-destructive/40 text-destructive rounded-lg border p-3 text-sm">
      {error}
    </p>
  );

  if (stage === "start")
    return (
      <div className="mx-auto flex h-full w-full max-w-2xl flex-col justify-center gap-6 p-4">
        <div className="flex flex-col gap-2 text-center">
          <h2 className="text-3xl font-medium tracking-tight">{t("maps.chatTitle")}</h2>
          <p className="text-muted-foreground">{maps ? t("maps.chatIntro") : t("maps.chatIntroOwn")}</p>
        </div>
        {alert}
        {box(true)}
        <div className="flex flex-wrap justify-center gap-2">
          {maps && (
            <>
              <button type="button" className={button("outline", "sm") + " rounded-full"} onClick={() => (setHint("link"), composer.current?.focus())}>
                <Link /> {t("maps.pasteLink")}
              </button>
              <button type="button" className={button("outline", "sm") + " rounded-full"} onClick={() => (setHint("search"), composer.current?.focus())}>
                <MapPin /> {t("maps.findInCity")}
              </button>
            </>
          )}
          <button type="button" className={button("outline", "sm") + " rounded-full"} onClick={startOwn}>
            <LayoutTemplate /> {t("maps.fromTemplate")}
          </button>
          {workspace && (
            <a href={`/?settings=members&workspace=${encodeURIComponent(workspace)}`} className={button("outline", "sm") + " rounded-full"}>
              <UserPlus /> {t("maps.invite")}
            </a>
          )}
        </div>
      </div>
    );

  const user = (text: string) => (
    <div className="flex justify-end">
      <p className="bg-muted max-w-[80%] rounded-2xl rounded-br-md px-3.5 py-2 text-sm break-words whitespace-pre-wrap">{text}</p>
    </div>
  );
  const assistant = (node: React.ReactNode) => <div className="text-sm">{node}</div>;
  const card = questions[stage];

  // The location pages card: the /sites dialog's "Location pages" step (see its inline script).
  const field = "flex flex-col gap-1.5 text-sm font-medium";
  const countries = COUNTRY_CODES.map((c) => ({ value: c, label: c === "OTHER" ? regionName(c) : `${regionName(c)} (${c})`, icon: c === "OTHER" ? undefined : <img src={`/flags/${c.toLowerCase()}.svg`} alt="" loading="lazy" className="h-3 w-4 shrink-0 rounded-[2px] object-cover" /> })).sort((x, y) => +(x.value === "OTHER") - +(y.value === "OTHER") || x.label.localeCompare(y.label, document.documentElement.lang || undefined));
  const every = (key: string, list: string[], picks: string[]) => (
    <button type="button" className="font-normal underline-offset-4 hover:underline" onClick={() => pickPlaces(key, list, list, picks.length !== list.length)}>
      {picks.length === list.length ? t("home.geoSelectNone") : t("home.geoSelectAll")}
    </button>
  );
  const checks = (key: string, list: string[], picks: string[], className: string) => (
    <div className={`grid gap-x-4 gap-y-1.5 overflow-y-auto p-3 sm:grid-cols-2 md:grid-cols-3 ${className}`}>
      {list.map((name) => (
        <label key={name} className="flex min-w-0 cursor-pointer items-center gap-2 text-sm font-normal">
          <input type="checkbox" checked={picks.includes(name)} onChange={(e) => pickPlaces(key, list, [name], e.target.checked)} className="accent-primary size-4 shrink-0" />
          <span className="truncate" title={name}>
            {name}
          </span>
        </label>
      ))}
    </div>
  );
  const geoFields = (
    <div className="flex flex-col gap-3">
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="accent-primary mt-0.5 size-4" checked={geoPages} onChange={(e) => toggleGeo(e.target.checked)} />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{t("home.geoPages")}</span>
          <span className="text-muted-foreground text-xs">{t("home.geoPagesHint")}</span>
        </span>
      </label>
      {geoPages && (
        <div className="flex flex-col gap-4 rounded-xl border p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className={field}>
              <label htmlFor="chat-geo-country">{t("home.geoCountry")}</label>
              <Select id="chat-geo-country" value={geoCountry} onChange={pickGeoCountry} options={countries} className="w-full" />
            </div>
            <div className={field}>
              <label htmlFor="chat-geo-area">{t("home.geoAreaType")}</label>
              <Select id="chat-geo-area" value={geoAreaType} onChange={(v) => (setGeoAreaType(v), setGeoParent(""))} options={geoLevels.map((l) => ({ value: l.key, label: t(l.labelKey as Key) }))} className="w-full" />
            </div>
          </div>
          {geoMode === "loading" && <span className="text-muted-foreground text-xs">{t("home.geoLoading")}</span>}
          {geoMode === "list" && geoData === "city" && (
            <div className={field}>
              <label htmlFor="chat-geo-state">{t(geoLevels[0].labelKey as Key)}</label>
              <Select
                id="chat-geo-state"
                value=""
                placeholder={t("home.geoAddState")}
                onChange={(code) => setGeoGroups({ country: geoCountry, codes: [...stateCodes, code] })}
                options={(statesList ?? []).filter((st) => !stateCodes.includes(st.code)).map((st) => ({ value: st.code, label: st.name }))}
                className="w-full"
              />
            </div>
          )}
          {geoMode === "list" && (
            <div className={field}>
              <div className="flex items-center justify-between gap-2">
                <span>{t("home.step.geo.sub")}</span>
                <span className="text-muted-foreground flex items-center gap-3 text-xs font-normal">
                  <span className="tabular-nums">{t("home.geoSelected", { n: geoBody.places.length, total: geoTotal })}</span>
                  {geoData === "state" && every(geoCountry, stateNames, geoPicks[geoCountry] ?? [])}
                </span>
              </div>
              {geoData === "state"
                ? checks(geoCountry, stateNames, geoPicks[geoCountry] ?? [], "max-h-56 rounded-lg border")
                : groups.map((g) => (
                    <div key={g.code} className="rounded-lg border">
                      <div className="flex items-center gap-2 py-1 ps-3 pe-1">
                        <span className="truncate">{g.parent}</span>
                        {g.list?.length ? (
                          <span className="text-muted-foreground text-xs font-normal tabular-nums">
                            {g.names.length} / {g.list.length}
                          </span>
                        ) : null}
                        <span className="ms-auto flex items-center gap-2 text-xs">
                          {g.list?.length ? every(g.key, g.list, g.names) : null}
                          <button
                            type="button"
                            className={button("ghost", "icon") + " text-destructive"}
                            aria-label={t("home.geoRemoveState", { name: g.parent })}
                            title={t("home.geoRemoveState", { name: g.parent })}
                            onClick={() => setGeoGroups({ country: geoCountry, codes: stateCodes.filter((c) => c !== g.code) })}
                          >
                            <Trash2 />
                          </button>
                        </span>
                      </div>
                      {g.list?.length ? (
                        checks(g.key, g.list, g.names, "max-h-40 border-t")
                      ) : g.list === undefined || g.list === null ? (
                        <span className={`block border-t px-3 py-2 text-xs font-normal ${g.list === null ? "text-destructive" : "text-muted-foreground"}`}>{g.list === null ? t("home.geoGroupFailed") : t("home.geoLoading")}</span>
                      ) : null}
                    </div>
                  ))}
              {geoOver && <span className="text-destructive text-xs font-normal">{t("home.geoTooMany", { max: String(MAX_PLACES) })}</span>}
            </div>
          )}
          {geoMode === "text" && (
            <>
              {statesList === null && <span className="text-muted-foreground text-xs">{t("home.geoLoadFailed")}</span>}
              {geoParentKey && (
                <div className={field}>
                  <label htmlFor="chat-geo-parent">{t("home.geoParentFor", { area: t(geoParentKey as Key) })}</label>
                  <input id="chat-geo-parent" className={inputClass + " h-9"} maxLength={80} value={geoParent} onChange={(e) => setGeoParent(e.target.value)} />
                </div>
              )}
              <div className={field}>
                <label htmlFor="chat-geo-places">{t("home.geoPlaces")}</label>
                <textarea id="chat-geo-places" rows={3} className={inputClass + " min-h-20 py-2"} value={geoPlaces} onChange={(e) => setGeoPlaces(e.target.value)} placeholder={placeExamples(geoCountry, geoAreaType).join("\n")} />
                <span className="text-muted-foreground text-xs font-normal">{t("home.geoPlacesHint")}</span>
              </div>
            </>
          )}
          {!geoBusy && !geoBody.places.length && <span className="text-destructive text-xs">{t("home.geoPlacesRequired")}</span>}
        </div>
      )}
    </div>
  );

  // The sub-services card: a group per service, as the location card's province groups.
  const subsFields = (
    <div className="flex flex-col gap-3">
      {subServices.map((service) => {
        const list = subList(service);
        const picks = subPicked(service);
        return (
          <div key={service} className="rounded-lg border text-sm">
            <div className="flex items-center gap-2 py-1 ps-3 pe-1">
              <span className="truncate font-medium">{service}</span>
              {list.length > 0 && (
                <span className="text-muted-foreground text-xs font-normal tabular-nums">
                  {picks.length} / {list.length}
                </span>
              )}
              {list.length > 0 && (
                <button type="button" className="ms-auto py-1.5 text-xs font-normal underline-offset-4 hover:underline" onClick={() => pickSubs(service, list, picks.length !== list.length)}>
                  {picks.length === list.length ? t("home.geoSelectNone") : t("home.geoSelectAll")}
                </button>
              )}
            </div>
            {list.length > 0 ? (
              <div className="grid gap-x-4 gap-y-1.5 border-t p-3 sm:grid-cols-2 md:grid-cols-3">
                {list.map((name) => (
                  <label key={name} className="flex min-w-0 cursor-pointer items-center gap-2 font-normal">
                    <input type="checkbox" checked={picks.includes(name)} onChange={(e) => pickSubs(service, [name], e.target.checked)} className="accent-primary size-4 shrink-0" />
                    <span className="truncate" title={name}>
                      {name}
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              subsLoading && <span className="text-muted-foreground block border-t px-3 py-2 text-xs">{t("maps.subsFinding")}</span>
            )}
            <div className="flex items-center gap-2 border-t p-2">
              <input
                aria-label={t("maps.subsAddTo", { name: service })}
                placeholder={t("maps.subsAddPlaceholder")}
                maxLength={200}
                className={inputClass + " h-8 flex-1"}
                value={subDraft[service] ?? ""}
                onChange={(e) => setSubDraft((d) => ({ ...d, [service]: e.target.value }))}
                onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && (e.preventDefault(), addSub(service))}
              />
              <button type="button" className={button("outline", "sm")} disabled={!(subDraft[service] ?? "").trim()} onClick={() => addSub(service)}>
                <Plus /> {t("maps.subsAdd")}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* relative: the cards' sr-only inputs are positioned in here, not in the page (where they made it scroll). */}
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
          {first && user(first)}
          {flow.slice(0, at).map((s) => {
            const [q, a] = done[s] ?? [null, null];
            return (
              <div key={s} className="flex flex-col gap-4">
                {q && assistant(<span className="text-muted-foreground">{q}</span>)}
                {a && user(a)}
              </div>
            );
          })}

          {stage === "search" &&
            assistant(
              <div className="bg-card grid gap-2 rounded-xl border p-3">
                <div className="flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin" />
                  {link ? t("maps.reading") : t("maps.searchingFor", { what: first, city: city?.label ?? "" })} {job && job.places > 0 && t("maps.found", { n: job.places })}
                  <span className="text-muted-foreground ml-auto tabular-nums">{job?.percent ?? 0}%</span>
                </div>
                <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                  <div className="bg-primary h-full transition-all" style={{ width: `${Math.max(job?.percent ?? 0, 3)}%` }} />
                </div>
              </div>,
            )}

          {card && (
            <ClarifyingQuestions
              key={stage}
              questions={[card]}
              position={position}
              error={error}
              loading={stage === "services" ? servicesTip.busy : stage === "subs" ? subsLoading : isOwn(stage) && ownTip(stage)?.busy}
              onSubmit={(a) => answered[stage]?.(a[0])}
              onBack={back}
              onDismiss={() => restart("")}
              onCustomChange={stage === "city" ? (_, v) => (setWhere(v), setError("")) : undefined}
              title={stage === "city" ? t("maps.finding", { what: first }) : t("maps.fewQuestions")}
              subtitle={t("maps.subtitle")}
              primary={stage === "languages" ? { value: def, onChange: setDef, label: t("configure.default") } : undefined}
              ready={stage === "geo" ? geoReady : stage === "subs" ? true : undefined}
            >
              {stage === "geo" && geoFields}
              {stage === "subs" && subsFields}
            </ClarifyingQuestions>
          )}

          {stage === "choice" && (
            <section className="bg-card flex flex-col gap-3 rounded-xl border p-3 text-sm" aria-label={t("maps.choiceQ", { what: first })}>
              <p>{t("maps.choiceQ", { what: first })}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={button("primary")} onClick={startOwn}>
                  <LayoutTemplate /> {t("maps.choiceOwn")}
                </button>
                <button type="button" className={button("outline")} onClick={() => (setOwn(false), setError(""), setStage("city"))}>
                  <MapPin /> {t("maps.choiceMaps")}
                </button>
              </div>
            </section>
          )}

          {stage === "pick" && (
            <section className="bg-card flex flex-col gap-3 rounded-xl border p-3" aria-label={t("maps.choose")}>
              <p className="text-sm">{link ? t("maps.isRight") : t("maps.foundPicked", { n: places.length })}</p>
              <div className="flex flex-wrap items-center gap-3">
                <div className={tabList}>
                  {([["none", t("maps.noWebsite")], ["has", t("maps.hasWebsite")], ["all", t("maps.all")]] as const).map(([id, label]) => (
                    <button key={id} type="button" data-state={filter === id ? "active" : undefined} className={tabTrigger} onClick={() => setFilter(id)}>
                      {label} <span className="text-muted-foreground tabular-nums">{counts[id]}</span>
                    </button>
                  ))}
                </div>
                <label className="text-muted-foreground ml-auto flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={allShown} onChange={(e) => toggle(shown.map((p) => p.id), e.target.checked)} className="accent-primary size-4" /> {t("maps.allShown")}
                </label>
              </div>
              <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border">
                {shown.map((p) => (
                  <li key={p.id}>
                    <label className="hover:bg-muted/30 flex cursor-pointer items-start gap-3 px-3 py-2.5 text-sm">
                      <input type="checkbox" checked={picked.has(p.id)} onChange={(e) => toggle([p.id], e.target.checked)} className="accent-primary mt-0.5 size-4" />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <a href={p.link} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                            {p.title}
                          </a>
                          {p.rating && (
                            <span className="inline-flex items-center gap-1 text-xs">
                              <Star className="size-3.5 fill-amber-400 text-amber-400" /> {p.rating} <span className="text-muted-foreground">({p.reviews || 0})</span>
                            </span>
                          )}
                          {p.website ? (
                            <a href={p.website} target="_blank" rel="noreferrer" className="text-muted-foreground inline-flex items-center gap-1 text-xs hover:underline">
                              <Globe className="size-3.5" /> {host(p.website)}
                            </a>
                          ) : (
                            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 text-xs text-amber-700 dark:text-amber-300">{t("maps.noWebsite")}</span>
                          )}
                        </span>
                        <span className="text-muted-foreground truncate text-xs">{[p.category, p.phone, p.address].filter(Boolean).join(" · ")}</span>
                      </span>
                    </label>
                  </li>
                ))}
                {shown.length === 0 && <li className="text-muted-foreground p-6 text-center text-sm">{t("maps.empty")}</li>}
              </ul>
              <div className="flex gap-2">
                <button type="button" className={button("ghost") + " text-muted-foreground"} onClick={back}>
                  {t("common.back")}
                </button>
                <button type="button" className={button("primary") + " ml-auto"} disabled={!selected.length} onClick={next}>
                  {t("maps.continue", { n: selected.length })}
                </button>
              </div>
            </section>
          )}

          {stage === "confirm" && (
            <section className="bg-card flex flex-col gap-3 rounded-xl border p-3 text-sm" aria-label={t("maps.summary")}>
              <p className="font-medium">{t("maps.ready", { sites })}</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt className="text-muted-foreground">{t("maps.businesses")}</dt>
                <dd>{names}</dd>
                <dt className="text-muted-foreground">{t("maps.template")}</dt>
                <dd>{chosen?.name}</dd>
                <dt className="text-muted-foreground">{t("home.languages")}</dt>
                <dd>{langs}</dd>
                <dt className="text-muted-foreground">{t("maps.account")}</dt>
                <dd>{owner}</dd>
              </dl>
              <p className="text-muted-foreground">
                {only?.manual ? t("maps.createsOwn") : t(selected.length === 1 ? "maps.createsOne" : "maps.createsMany", { n: selected.length })}
              </p>
              <div className="flex gap-2">
                <button type="button" className={button("ghost") + " text-muted-foreground"} onClick={back}>
                  {t("common.back")}
                </button>
                <button type="button" className={button("outline")} onClick={() => restart("")}>
                  {t("common.cancel")}
                </button>
                <button type="button" className={button("primary") + " ml-auto"} disabled={!template || !owner || !def} onClick={create}>
                  {t("maps.create", { sites })}
                </button>
              </div>
            </section>
          )}

          {stage === "create" &&
            assistant(
              <div className="flex flex-col gap-3">
                <p>{finished ? t("common.done") : t("maps.creating", { sites })}</p>
                {chosen?.thumbnail && (
                  // The chosen template "being written" while it waits; still and sharp once done.
                  <div className="bg-muted relative aspect-video w-full max-w-md overflow-hidden rounded-xl border">
                    <img src={chosen.thumbnail} alt="" className={"size-full object-cover object-top" + (finished ? "" : " motion-safe:animate-[ken-burns_14s_ease-in-out_infinite_alternate]")} />
                    {!finished && (
                      <>
                        <div className="bg-background/30 absolute inset-0" />
                        <div className="via-primary/25 absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-transparent to-transparent motion-safe:animate-[scan-down_2.8s_linear_infinite] motion-reduce:hidden" />
                      </>
                    )}
                  </div>
                )}
                <ul className="bg-card divide-y rounded-xl border">
                  {selected.map((p) => {
                    const m = made[p.id];
                    return (
                      <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5">
                        {m?.state === "done" ? <Check className="size-4 text-emerald-600" /> : m?.state === "failed" ? <X className="text-destructive size-4" /> : m?.state === "creating" ? <Loader2 className="size-4 animate-spin" /> : <span className="bg-muted size-4 rounded-full" />}
                        <span className="min-w-0 truncate font-medium">{p.title}</span>
                        <span className="text-muted-foreground truncate text-xs">
                          {owner}/{m?.name}
                        </span>
                        {m?.state === "creating" && (
                          <span className="order-last flex w-full items-center gap-2 text-xs">
                            <span className="text-muted-foreground shrink-0">{t(m.step ? STEP[m.step] : "maps.stepStart")}</span>
                            <span role="progressbar" aria-label={t(m.step ? STEP[m.step] : "maps.stepStart")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={m.percent ?? 0} className="bg-muted h-1.5 min-w-0 flex-1 overflow-hidden rounded-full">
                              <span className="bg-primary block h-full transition-[width] duration-700" style={{ width: `${m.percent ?? 0}%` }} />
                            </span>
                            <span className="text-muted-foreground shrink-0 tabular-nums">{new Intl.NumberFormat(document.documentElement.lang || undefined, { style: "percent" }).format((m.percent ?? 0) / 100)}</span>
                          </span>
                        )}
                        {m?.error && (
                          <span className="text-destructive truncate text-xs" title={m.error}>
                            {m.error}
                          </span>
                        )}
                        {m?.notes?.length ? (
                          <span className="truncate text-xs text-amber-700 dark:text-amber-300" title={m.notes.join("\n")}>
                            {t("maps.kept")}
                          </span>
                        ) : null}
                        {m?.url && (
                          <a href={m.url} className={button("ghost", "sm") + " ml-auto"}>
                            <ExternalLink /> {t("home.openSite")}
                          </a>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {finished && (
                  <a href="/sites" className={button("primary") + " w-fit"}>
                    {t("maps.backToWorkspace")}
                  </a>
                )}
              </div>,
            )}

          {!card && alert}
        </div>
      </div>
      <div className="mx-auto w-full max-w-3xl p-4 pt-0">{box(false)}</div>
    </div>
  );
}
