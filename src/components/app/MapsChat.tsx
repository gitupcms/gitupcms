import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Check, ExternalLink, Globe, ImagePlus, LayoutTemplate, Link, Loader2, MapPin, Plus, Star, UserPlus, WandSparkles, X } from "lucide-react";
import { button, inputClass, tabList, tabTrigger } from "@/components/ui/island";
import { useGeoPages } from "@/components/app/GeoPagesCard";
import ClarifyingQuestions from "@/components/app/ClarifyingQuestions";
import { limitQuestion, primaryOf, selectedValues, splitList, type ClarifyingQuestion, type QuestionAnswer } from "@/lib/questionnaire";
import { countryCode, countryForLocale } from "@/lib/areas";
import { t, type Key } from "@/lib/i18n-react";
import type { CreateStep } from "@/lib/createprogress";
import { manualPlace, placeRepoName as repoName, placeSettings, type Place } from "@/lib/place";
import { adminRegion, isOwn, OWN, useOwnBusiness, type OwnStage } from "@/components/app/useOwnBusiness";
import BuildPreview from "@/components/app/BuildPreview";
import { swatches, typedPalette, type Palette } from "@/lib/palette";
import { asDataUrl, asPhoto } from "@/components/app/shrink";

type City = { label: string; lat: string; lon: string; country: string };
type Template = { id: string; name: string; thumbnail: string | null; lang: string | null; languages: string[] | null; geoPages: boolean; subServices: boolean; palette: boolean };
type Upload = { name: string; data: string };
const MAX_PHOTOS = 10;
type Made = { state: "waiting" | "creating" | "done" | "failed"; name: string; url?: string; error?: string; notes?: string[]; percent?: number; step?: CreateStep };
const STEP: Record<CreateStep, Key> = { repo: "maps.stepRepo", copy: "maps.stepCopy", writing: "maps.writing", photos: "maps.stepPhotos", upload: "maps.stepUpload" };
// maps: the Google Maps paths (scraper set up, Agency plan); without it the chat only builds your own business's site.
type Props = { templates: Template[]; accounts: string[]; workspace?: string | null; fromLink?: boolean; maps: boolean; /** Stock photo services with a key on this server. */ stock: string[] };
// geo: the location pages on one card, as in the /sites dialog (on or off, country, level, places). subs: every service's sub-services on one card.
type Stage = "start" | "choice" | OwnStage | "city" | "size" | "search" | "pick" | "services" | "template" | "subs" | "languages" | "geo" | "account" | "palette" | "photos" | "confirm" | "create";
const CARDS: Stage[] = ["ownField", "ownName", "city", "size", "services", "ownAbout", "ownPhone", "ownEmail", "ownAddress", "template", "subs", "palette", "languages", "geo", "account", "photos"];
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

/** Sites as a chat: your own business typed in, or Google Maps (a link or a kind of business), then question cards, then the sites. */
export default function MapsChat(props: Props) {
  // A new message or the X starts a fresh chat: remounting drops all of its state.
  const [run, setRun] = useState({ n: 0, first: "" });
  return <Chat key={run.n} {...props} first={run.first} restart={(first) => setRun((r) => ({ n: r.n + 1, first }))} />;
}

function Chat({ templates, accounts, workspace, fromLink, maps, stock, first, restart }: Props & { first: string; restart: (first: string) => void }) {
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
  // Sub-services card: lists asked for on their own (services the "all" suggestions didn't cover), the picks per
  // service (none yet: all of its list), the owner's own additions, and what each group's add field holds.
  const [subFetched, setSubFetched] = useState<Record<string, string[]>>({});
  const [subBusy, setSubBusy] = useState(false);
  const [subPicks, setSubPicks] = useState<Record<string, string[]>>({});
  const [subExtra, setSubExtra] = useState<Record<string, string[]>>({});
  const [subDraft, setSubDraft] = useState<Record<string, string>>({});
  const [owner, setOwner] = useState(accounts[0] ?? "");
  // Colours (asked for once per business, when the template is picked) and the owner's own pictures: one business only.
  const [palettes, setPalettes] = useState<{ id: string; list: Palette[]; busy: boolean } | null>(null);
  const [palette, setPalette] = useState<Palette | null>(null);
  const [logo, setLogo] = useState<Upload | null>(null);
  const [photos, setPhotos] = useState<Upload[]>([]);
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
  // Location pages: the business's country, else the site's language (TR → TR, en → US…); its state starts added by its address or searched city.
  const geo = useGeoPages({ found: countryCode(only?.country || city?.country || "") ?? countryForLocale(chosen?.lang ?? def), near: `${only?.address ?? ""} ${city?.label ?? ""}` });
  const geoFlow: Stage[] = chosen?.geoPages ? ["geo"] : [];
  // The template's service pages have sub-services (detected from its code): one card for one business's services.
  const subsFlow: Stage[] = chosen?.subServices && only ? ["subs"] : [];
  const found: Stage[] = own ? ["ownField", "ownName"] : [...(link ? [] : (["city", "size"] as Stage[])), "search", "pick"];
  const flow: Stage[] = [...(ask ? (["choice"] as Stage[]) : []), ...found, ...(only || own ? (["services"] as Stage[]) : []), ...(own ? (["ownAbout", "ownPhone", "ownEmail", "ownAddress"] as Stage[]) : []), "template", ...(chosen?.palette && only ? (["palette"] as Stage[]) : []), ...subsFlow, "languages", ...geoFlow, ...(accounts.length > 1 ? (["account"] as Stage[]) : []), ...(only ? (["photos"] as Stage[]) : []), "confirm", "create"];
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

  const paletteFor = only ? `${only.title}\n${only.category}` : "";
  const askPalettes = (wish?: string): Promise<Palette[]> =>
    post("/api/maps/services", { kind: "palettes", name: only!.title, categories: only!.categories, description: only!.description, lang: guessLang, wish }).then((r) => r.palettes ?? []);
  useEffect(() => {
    if ((stage !== "template" && stage !== "palette") || !only || palettes?.id === paletteFor) return;
    const id = paletteFor;
    setPalette(null);
    setPalettes({ id, list: [], busy: true });
    askPalettes().then(
      (list) => setPalettes((c) => (c?.id === id ? { id, list, busy: false } : c)),
      () => setPalettes((c) => (c?.id === id ? { id, list: [], busy: false } : c)),
    );
  }, [stage, paletteFor]);
  const [mixing, setMixing] = useState(false);

  const ownServices = servicesText !== null ? splitList(servicesText) : [];
  // The services card: your own business's from its pack, a Maps place's asked for on their own.
  const servicesTip = own ? ownServicesTip : { busy: Boolean(suggested?.busy), list: suggested?.list ?? [] };

  // Only the chat scrolls: scrollIntoView also scrolled the page when it had overflow, leaving the card at the top over empty space.
  useEffect(() => void scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }), [stage, job?.percent, made, suggested?.busy, palettes?.busy, photos.length, error]);

  // The sites' language defaults to the searched city's country (TR → tr) when the template has it.
  const startLang = (t: Template | undefined) => {
    const c = selected[0]?.manual ? guessLang : (city?.country || selected[0]?.country || "").toLowerCase();
    return t?.languages?.includes(c) ? c : (t?.lang ?? t?.languages?.[0] ?? "en");
  };
  // As on the home page: null leaves a single-language template as it is; a multilingual one keeps only the picked language(s).
  const i18n = !available && locales.length < 2 ? null : { locales, defaultLocale: def, prefixDefaultLocale: false };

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
    palette: {
      question: t("maps.paletteQ"),
      why: palettes?.busy ? t("maps.paletteFinding") : t("maps.paletteWhy"),
      placeholder: t("maps.palettePlaceholder"),
      // A palette made from the owner's words stays on Back.
      options: [...(palettes?.list ?? []), ...(palette && !palettes?.list.some((p) => p.name === palette.name) ? [palette] : [])].map((p) => ({ label: p.name, description: p.note, colors: swatches(p), selected: p.name === palette?.name })),
    },
    photos: { question: t("maps.photosQ"), why: stock.length ? t("maps.photosWhyStock", { sources: stock.join(", ") }) : t("maps.photosWhy"), allow_custom: false, required: true },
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
    // Its fields are the card's own (useGeoPages), as are the sub-services card's (subsFields).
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
      geo.reset();
      next();
    },
    languages: (a) => {
      const picked = selectedValues(questions.languages!, a);
      const list = picked.length ? picked : [startLang(chosen)];
      setLocales(list);
      setDef(primaryOf(list, def));
      next();
    },
    palette: async (a) => {
      const text = a.custom.trim();
      if (!text) return setPalette(palettes?.list.find((p) => p.name === a.selected[0]) ?? (a.selected.length ? palette : null)), next();
      const typed = typedPalette(text);
      if (typed) return setPalette(typed), next();
      setError("");
      setMixing(true);
      const made = (await askPalettes(text).catch(() => []))[0];
      setMixing(false);
      if (!made) return setError(t("maps.paletteFailed"));
      setPalette(made);
      next();
    },
    photos: () => next(),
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
        const site = await post("/api/templates", { progressId, template, owner, name, preview: false, settings: placeSettings(p, p.country || city?.country || ""), business: { ...p, services: servicesOf(p), ...(subBody && { subServices: subBody }) }, i18n, geoPages: geo.on ? geo.body : false, ...(only && { palette, uploads: { logo: logo?.data, photos: photos.map((x) => x.data) } }) });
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
  const uploaded = [logo && t("maps.logo"), photos.length && t("maps.photoCount", { n: photos.length })].filter(Boolean).join(", ");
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
    geo: [t("home.step.geo"), geo.summary],
    account: [t("maps.accountShort"), owner],
    palette: [t("maps.paletteQ"), palette?.name ?? t("maps.paletteTemplate")],
    photos: [t("maps.photosQ"), uploaded || t("maps.photosNone")],
    confirm: [null, t("maps.create", { sites })],
  };

  const send = (message = text) => {
    if (!message.trim() || stage === "search" || stage === "create") return;
    restart(message.trim());
  };
  const placeholder = !maps ? t("maps.hintOwn") : hint === "link" ? t("maps.hintLink") : hint === "search" ? t("maps.hintSearch") : t("maps.hintDefault");
  const box = () => (
    <form className="relative" onSubmit={(e) => (e.preventDefault(), send())}>
      <textarea
        ref={composer}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), send())}
        rows={3}
        placeholder={stage === "start" ? placeholder : t("maps.startOver")}
        aria-label={t("maps.message")}
        disabled={stage === "search" || stage === "create"}
        className={`${inputClass} resize-none py-2 pr-22`}
      />
      <button type="submit" className={`${button("primary", "icon")} absolute right-2 bottom-2`} aria-label={stage === "start" ? t("maps.build") : t("maps.send")} disabled={!text.trim() || stage === "search" || stage === "create"}>
        <ArrowUp />
      </button>
    </form>
  );
  const alert = error && (
    <p role="alert" className="border-destructive/40 text-destructive rounded-lg border p-3 text-sm">
      {error}
    </p>
  );

  const user = (text: string) => (
    <div className="flex justify-end">
      <p className="bg-muted max-w-[80%] rounded-2xl rounded-br-md px-3.5 py-2 text-sm break-words whitespace-pre-wrap">{text}</p>
    </div>
  );
  const assistant = (node: React.ReactNode) => <div className="text-sm">{node}</div>;
  const card = questions[stage];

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

  const [reading, setReading] = useState(false);
  const pick = async (files: FileList | null, as: "logo" | "photo") => {
    if (!files?.length) return;
    setError("");
    setReading(true);
    try {
      if (as === "logo") setLogo({ name: files[0].name, data: await asDataUrl(files[0]) });
      else {
        const read = await Promise.all([...files].slice(0, MAX_PHOTOS - photos.length).map(async (f) => ({ name: f.name, data: await asPhoto(f) })));
        setPhotos((p) => [...p, ...read].slice(0, MAX_PHOTOS));
      }
    } catch {
      setError(t("maps.photosBad"));
    }
    setReading(false);
  };
  const thumb = (u: Upload, key: string | number, remove: () => void, fit: string) => (
    <li key={key} className="relative">
      <img src={u.data} alt={u.name} className={`bg-muted size-16 rounded-lg border ${fit}`} />
      <button type="button" onClick={remove} aria-label={t("maps.photoRemove", { name: u.name })} className="bg-background absolute -top-1.5 -right-1.5 rounded-full border p-0.5 shadow-sm">
        <X className="size-3.5" />
      </button>
    </li>
  );
  const photosFields = (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        {(["logo", "photo"] as const).map((kind) => (
          <label key={kind} className={`${button("outline", "sm")} has-focus-visible:ring-ring/50 cursor-pointer has-focus-visible:ring-3 ${kind === "photo" && photos.length >= MAX_PHOTOS ? "pointer-events-none opacity-50" : ""}`}>
            <ImagePlus /> {t(kind === "logo" ? "maps.logoUpload" : "maps.photoUpload")}
            <input type="file" accept="image/*" multiple={kind === "photo"} disabled={reading || (kind === "photo" && photos.length >= MAX_PHOTOS)} className="sr-only" onChange={(e) => (void pick(e.target.files, kind), (e.target.value = ""))} />
          </label>
        ))}
        {reading && <Loader2 className="size-4 animate-spin self-center" />}
      </div>
      {(logo || photos.length > 0) && (
        <ul className="flex flex-wrap gap-3">
          {logo && thumb(logo, "logo", () => setLogo(null), "object-contain p-1")}
          {photos.map((p, i) => thumb(p, i, () => setPhotos((all) => all.filter((x) => x !== p)), "object-cover"))}
        </ul>
      )}
    </div>
  );

  const chat = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1 border-b px-2 py-2">
        <WandSparkles className="ml-1 size-4 shrink-0" />
        <h1 className="ml-1 truncate text-sm font-semibold">{t("clientsNew.title")}</h1>
      </div>
      {/* relative: the cards' sr-only inputs are positioned in here, not in the page (where they made it scroll). */}
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="flex w-full flex-col gap-4 p-4">
          {stage === "start" && (
            <div className="text-muted-foreground grid gap-2 text-sm">
              <p>{t("maps.subtitle")}</p>
            </div>
          )}
          {stage === "start" &&
            maps && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={button("outline", "sm") + " rounded-full"} onClick={() => (setHint("link"), composer.current?.focus())}>
                  <Link /> {t("maps.pasteLink")}
                </button>
                <button type="button" className={button("outline", "sm") + " rounded-full"} onClick={() => (setHint("search"), composer.current?.focus())}>
                  <MapPin /> {t("maps.findInCity")}
                </button>
              </div>
            )}
          {stage === "start" && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={button("outline", "sm") + " rounded-full"} onClick={startOwn}>
                <LayoutTemplate /> {t("maps.fromTemplate")}
              </button>
              {workspace && (
                <a href={`/?settings=members&workspace=${encodeURIComponent(workspace)}`} className="text-muted-foreground text-xs underline-offset-4 hover:underline">
                  {t("maps.invite")}
                </a>
              )}
            </div>
          )}
          {stage !== "start" && first && user(first)}
          {stage !== "start" && flow.slice(0, at).map((s) => {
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
              busy={mixing || reading}
              onPick={stage === "palette" ? (label) => setPalette(palettes?.list.find((p) => p.name === label) ?? palette) : undefined}
              loading={stage === "palette" ? Boolean(palettes?.busy) : stage === "services" ? servicesTip.busy : stage === "subs" ? subsLoading : isOwn(stage) && ownTip(stage)?.busy}
              onSubmit={(a) => answered[stage]?.(a[0])}
              onBack={back}
              onDismiss={() => restart("")}
              onCustomChange={stage === "city" ? (_, v) => (setWhere(v), setError("")) : undefined}
              title={stage === "city" ? t("maps.finding", { what: first }) : t("maps.fewQuestions")}
              subtitle={t("maps.subtitle")}
              primary={stage === "languages" ? { value: def, onChange: setDef, label: t("configure.default") } : undefined}
              ready={stage === "geo" ? geo.ready : stage === "subs" || stage === "photos" ? true : undefined}
            >
              {stage === "geo" && geo.fields}
              {stage === "subs" && subsFields}
              {stage === "photos" && photosFields}
              {mixing && <p role="status" className="text-muted-foreground flex items-center gap-2 text-xs"><Loader2 className="size-3.5 animate-spin" /> {t("maps.paletteMixing")}</p>}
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
                {palette && (
                  <>
                    <dt className="text-muted-foreground">{t("maps.palette")}</dt>
                    <dd>{palette.name}</dd>
                  </>
                )}
                {uploaded && (
                  <>
                    <dt className="text-muted-foreground">{t("maps.photos")}</dt>
                    <dd>{uploaded}</dd>
                  </>
                )}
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
      <div className="w-full p-4 pt-0">{box()}</div>
    </div>
  );

  const firstPlace = selected[0];
  const previewContent = {
    brand: firstPlace?.title || business.name || "",
    category: firstPlace?.category || business.field || "",
    description: firstPlace?.description || business.description || "",
    services: firstPlace ? servicesOf(firstPlace) : Array.isArray(business.services) ? business.services : splitList(business.services ?? ""),
    phone: firstPlace?.phone || business.phone || "",
    email: firstPlace?.emails?.split(/[,;\s]+/).find(Boolean) || business.email || "",
    address: firstPlace?.address || business.address || "",
    locales: i18n?.locales.length ? i18n.locales : [def || chosen?.lang || "en"],
  };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col border-b lg:w-[360px] lg:flex-none lg:border-r lg:border-b-0">{chat}</section>
      <section className="bg-muted/30 flex min-h-0 min-w-0 flex-1 flex-col">
        <BuildPreview states={Object.values(made)} done={finished} active={stage === "create"} template={template} content={previewContent} locale={def || chosen?.lang || "en"} languages={chosen?.languages} palette={only ? palette : null} />
      </section>
    </div>
  );
}
