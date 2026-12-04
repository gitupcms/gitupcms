import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Check, ExternalLink, Globe, LayoutTemplate, Link, Loader2, MapPin, Star, UserPlus, X } from "lucide-react";
import { button, tabList, tabTrigger } from "@/components/ui/island";
import ClarifyingQuestions from "@/components/app/ClarifyingQuestions";
import { limitQuestion, selectedValues, splitList, type ClarifyingQuestion, type QuestionAnswer } from "@/lib/questionnaire";
import { AREA_COUNTRIES, COUNTRY_CODES, countryCode, countryForLocale, defaultAreaType, levelsFor, placeExamples, splitPlaces } from "@/lib/areas";
import { t, type Key } from "@/lib/i18n-react";
import { guessField, manualPlace, placeRepoName as repoName, placeSettings, type ManualBusiness, type Place } from "@/lib/place";

type City = { label: string; lat: string; lon: string; country: string };
type Template = { id: string; name: string; thumbnail: string | null; lang: string | null; languages: string[] | null; geoPages: boolean };
type Made = { state: "waiting" | "creating" | "done" | "failed"; name: string; url?: string; error?: string; notes?: string[] };
// maps: the Google Maps paths (scraper set up, Agency plan); without it the chat only builds your own business's site.
type Props = { templates: Template[]; accounts: string[]; workspace?: string | null; fromLink?: boolean; maps: boolean };
type Stage = "start" | "choice" | OwnStage | "city" | "size" | "search" | "pick" | "services" | "template" | "languages" | GeoStage | "account" | "confirm" | "create";

// Your own business, one question card each: the ManualBusiness key it fills and the AI suggestions it offers.
type OwnStage = "ownField" | "ownName" | "ownAbout" | "ownPhone" | "ownEmail" | "ownAddress";
const OWN: Record<OwnStage, { key: keyof ManualBusiness; tips?: "fields" | "names" | "descriptions"; required?: boolean }> = {
  ownField: { key: "field", tips: "fields", required: true },
  ownName: { key: "name", tips: "names", required: true },
  ownAbout: { key: "description", tips: "descriptions" },
  ownPhone: { key: "phone" },
  ownEmail: { key: "email" },
  ownAddress: { key: "address" },
};
const isOwn = (s: string): s is OwnStage => s in OWN;
// Location pages, one card each: on or off, the country (when the business's is unknown), the level, the parent area, the places.
type GeoStage = "geo" | "geoCountry" | "geoArea" | "geoParent" | "geoPlaces";
const CARDS: Stage[] = ["ownField", "ownName", "city", "size", "services", "ownAbout", "ownPhone", "ownEmail", "ownAddress", "template", "languages", "geo", "geoCountry", "geoArea", "geoParent", "geoPlaces", "account"];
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
const post = (url: string, body: unknown) => api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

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
  const [business, setBusiness] = useState<ManualBusiness>({});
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
  // The location pages card was answered: its No stays picked on Back.
  const [geoAsked, setGeoAsked] = useState(false);
  const [owner, setOwner] = useState(accounts[0] ?? "");
  const [made, setMade] = useState<Record<string, Made>>({});
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  // The typed-in business is the one place of the link path; null until it has a name and what it does.
  // The browser's region, unless the browser speaks another language than the admin (an English browser in Turkey): then the admin's.
  const [navLang, navRegion] = navigator.language.split("-");
  const region = navLang === document.documentElement.lang ? navRegion || countryForLocale(navigator.language) : countryForLocale(document.documentElement.lang);
  const ownPlace = manualPlace({ ...business, country: region === "OTHER" ? "" : region });
  const selected = own ? (ownPlace ? [ownPlace] : []) : places.filter((p) => picked.has(p.id));
  const only = selected.length === 1 ? selected[0] : null;
  const chosen = templates.find((t) => t.id === template);
  // A multilingual template offers its own languages only.
  const available = chosen?.languages ?? null;
  // Location pages: the country's own levels and the parent above the picked one.
  // The business's country, else the site's language (TR → TR, en → US…); OTHER asks for it.
  const geoFound = countryCode(only?.country || city?.country || "") ?? countryForLocale(chosen?.lang ?? def);
  const geoLevels = levelsFor(geoCountry);
  const parentKeyOf = (type: string) => {
    const i = geoLevels.findIndex((l) => l.key === type);
    return i > 0 ? geoLevels[i - 1].labelKey : null;
  };
  const geoParentKey = parentKeyOf(geoAreaType);
  const geoFlow: Stage[] = chosen?.geoPages ? ["geo", ...(geoPages ? ([...(geoFound === "OTHER" ? ["geoCountry"] : []), "geoArea", ...(geoParentKey ? ["geoParent"] : []), "geoPlaces"] as Stage[]) : [])] : [];
  // A message without a Maps link asks first: your own business's site, or a Maps search.
  const ask = maps && Boolean(first) && !link;
  const found: Stage[] = own ? ["ownField", "ownName"] : [...(link ? [] : (["city", "size"] as Stage[])), "search", "pick"];
  const flow: Stage[] = [...(ask ? (["choice"] as Stage[]) : []), ...found, ...(only || own ? (["services"] as Stage[]) : []), ...(own ? (["ownAbout", "ownPhone", "ownEmail", "ownAddress"] as Stage[]) : []), "template", "languages", ...geoFlow, ...(accounts.length > 1 ? (["account"] as Stage[]) : []), "confirm", "create"];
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
  // A typed-in business is written in the language the owner typed it in: the admin's.
  const guessLang = own || only?.manual ? document.documentElement.lang || navigator.language.split("-")[0] : country && languageName(country) !== country ? country : navigator.language.split("-")[0];
  // Your own business's services are asked for as soon as it has a name, before its card opens; a Maps place's when its card opens.
  // A typed-in business is always "manual": its name and field tell an old answer's suggestions from a new one's.
  const suggestFor = only ? (only.manual ? JSON.stringify([only.title, only.category]) : only.id) : "";
  useEffect(() => {
    if ((stage !== "services" && !own) || !only || only.services?.length || suggested?.id === suggestFor) return;
    const id = suggestFor;
    setSuggested({ id, list: [], busy: true });
    post("/api/maps/services", { name: only.title, categories: only.categories, description: only.description, lang: guessLang }).then(
      (r) => setSuggested((c) => (c?.id === id ? { ...c, list: r.services ?? [], busy: false } : c)),
      () => setSuggested((c) => (c?.id === id ? { ...c, list: [], busy: false } : c)),
    );
  }, [stage, suggestFor]);

  // AI suggestions for your own business's cards, asked for as soon as their input is known so they are there when the card opens:
  // fields from the message, names from the field (or the message's guess), descriptions from the name and field (from the services card on).
  const [tips, setTips] = useState<Record<string, { list: string[]; busy: boolean }>>({});
  const ownServices = servicesText !== null ? splitList(servicesText) : [];
  const fieldGuess = business.field || guessField(first);
  const tipKeys = {
    fields: JSON.stringify(["fields", first]),
    names: JSON.stringify(["names", fieldGuess]),
    descriptions: JSON.stringify(["descriptions", business.name ?? "", business.field ?? ""]),
  };
  const wanted = [
    ...(own || ask ? [{ kind: "fields", name: first }] : []),
    ...(own ? [{ kind: "names", name: fieldGuess }] : []),
    ...(own && (stage === "services" || stage === "ownAbout") ? [{ kind: "descriptions", name: business.name ?? "" }] : []),
  ] as { kind: keyof typeof tipKeys; name: string }[];
  useEffect(() => {
    for (const { kind, name } of wanted) {
      const key = tipKeys[kind];
      if (tips[key] || !name.trim()) continue;
      setTips((c) => ({ ...c, [key]: { list: [], busy: true } }));
      // The services go along for the descriptions, but a new pick does not ask again.
      post("/api/maps/services", { kind, name, categories: kind !== "fields" && fieldGuess ? [fieldGuess] : [], services: kind === "descriptions" ? ownServices : [], description: business.description ?? "", lang: guessLang }).then(
        (r) => setTips((c) => ({ ...c, [key]: { list: r.services ?? [], busy: false } })),
        () => setTips((c) => ({ ...c, [key]: { list: [], busy: false } })),
      );
    }
  }, [wanted.map((w) => tipKeys[w.kind]).join()]);
  const ownTip = (s: OwnStage) => (OWN[s].tips ? tips[tipKeys[OWN[s].tips!]] : undefined);
  const ownQuestion = (s: OwnStage): ClarifyingQuestion => {
    const { key, tips: kind, required } = OWN[s];
    const tip = ownTip(s);
    const current = String(business[key] ?? "");
    // The message itself says what the business does: that one first, then what was already answered (kept on Back), then the AI's.
    const options = [...new Set([...(s === "ownField" && guessField(first) ? [guessField(first)] : []), ...(current ? [current] : []), ...(tip?.list ?? [])])];
    return limitQuestion(
      {
        question: t(`maps.${s}Q` as Key),
        why: kind && tip?.busy ? t("maps.ownSuggesting") : t(`maps.${s}Why` as Key),
        placeholder: t(`maps.${s}Placeholder` as Key),
        options: options.map((label, i) => ({ label, recommended: s === "ownField" && i === 0, selected: label === current || (!current && s === "ownField" && i === 0) })),
        required,
      },
      kind === "descriptions" ? 3 : 5,
    );
  };

  useEffect(() => void end.current?.scrollIntoView({ block: "end", behavior: "smooth" }), [stage, job?.percent, made, suggested?.busy, error]);

  // The sites' language defaults to the searched city's country (TR → tr) when the template has it.
  const startLang = (t: Template | undefined) => {
    const c = selected[0]?.manual ? guessLang : (city?.country || selected[0]?.country || "").toLowerCase();
    return t?.languages?.includes(c) ? c : (t?.lang ?? t?.languages?.[0] ?? "en");
  };
  // As on the home page: null leaves a single-language template as it is; a multilingual one keeps only the picked language(s).
  const i18n = !available && locales.length < 2 ? null : { locales, defaultLocale: def, prefixDefaultLocale: false };
  const pickGeoCountry = (value: string) => (setGeoCountry(value), setGeoAreaType(defaultAreaType(value)), setGeoParent(""));
  // Switching on starts from the business's country.
  const toggleGeo = (on: boolean) => {
    setGeoPages(on);
    if (on) pickGeoCountry(geoFound);
  };

  // The owner's Services list when Google has one (a place found by its link), else its categories.
  const googleServices = (p: Place) => (p.services?.length ? p.services : (p.categories ?? []));
  const servicesOf = (p: Place) => (selected.length === 1 && servicesText !== null ? splitList(servicesText) : googleServices(p));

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
                why: only.manual ? (suggested?.busy ? t("maps.ownServicesFinding") : t("maps.ownServicesSuggest")) : suggested?.busy ? t("maps.servicesFinding") : t("maps.servicesNone"),
                // What was answered stays on Back, your own additions too.
                options: [...new Set([...(suggested?.list ?? []), ...ownServices])].map((s) => ({ label: s, selected: ownServices.includes(s) })),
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
        why: t("maps.languagesWhy", { lang: languageName(startLang(chosen)) }) + (available ? "" : " " + t("maps.languagesAddMore")),
        options: (available ?? [startLang(chosen)]).map((l) => ({ label: `${languageName(l)} (${l})`, value: l, selected: locales.includes(l), recommended: l === startLang(chosen) })),
        allow_multiple: true,
        allow_custom: true,
      },
      50,
    ),
    geo: {
      question: t("maps.geoQ"),
      why: t("home.geoPagesHint"),
      options: [
        { label: t("maps.geoYes"), recommended: true, selected: geoPages === true },
        { label: t("maps.geoNo"), selected: geoPages === false && geoAsked },
      ],
      allow_custom: false,
      required: true,
    },
    // The countries with their own levels first; any other one typed in.
    geoCountry: limitQuestion(
      {
        question: t("maps.geoCountryQ"),
        why: t("maps.geoCountryWhy"),
        options: [...new Set([...Object.keys(AREA_COUNTRIES), ...COUNTRY_CODES])].filter((c) => c !== "OTHER").map((c) => ({ label: regionName(c), value: c, selected: c === geoCountry })),
        placeholder: t("maps.geoCountryPlaceholder"),
        required: true,
      },
      8,
    ),
    geoArea: limitQuestion(
      {
        question: t("maps.geoAreaQ"),
        why: t("maps.geoAreaWhy", { country: regionName(geoCountry) }),
        options: geoLevels.map((l) => ({ label: t(l.labelKey as Key), value: l.key, selected: l.key === geoAreaType, recommended: l.key === defaultAreaType(geoCountry) })),
        allow_custom: false,
        required: true,
      },
      geoLevels.length,
    ),
    ...(geoParentKey
      ? {
          geoParent: {
            // Mid-sentence the level is lower case ("Hangi il?"); German nouns keep theirs.
            question: t("home.geoParentFor", { area: document.documentElement.lang === "de" ? t(geoParentKey as Key) : t(geoParentKey as Key).toLocaleLowerCase(document.documentElement.lang || undefined) }),
            // What was answered stays on Back.
            options: geoParent.trim() ? [{ label: geoParent.trim(), selected: true }] : undefined,
            placeholder: t("maps.geoParentPlaceholder", { example: placeExamples(geoCountry, geoLevels[geoLevels.findIndex((l) => l.key === geoAreaType) - 1]?.key)[0] ?? "" }),
          },
        }
      : {}),
    geoPlaces: limitQuestion(
      {
        question: t("maps.geoPlacesQ"),
        why: t("home.geoPlacesEmpty"),
        options: [...splitPlaces(geoPlaces).map((p) => ({ label: p, selected: true })), ...placeExamples(geoCountry, geoAreaType).map((p) => ({ label: p }))],
        placeholder: t("maps.geoPlacesPlaceholder"),
        allow_multiple: true,
      },
      100,
    ),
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
    const value = (a.custom.trim() || a.selected[0] || "").trim();
    if (OWN[s].required && !value) return setError(t("maps.ownRequired"));
    // Another field or name: the services suggested for the old one no longer fit.
    if ((s === "ownField" || s === "ownName") && value !== (business[OWN[s].key] ?? "")) (setSuggested(null), setServicesText(null));
    setBusiness((b) => ({ ...b, [OWN[s].key]: value }));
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
      const start = startLang(chosen);
      const codes = [...selectedValues(questions.languages!, a)];
      for (const raw of splitList(a.custom)) {
        const code = raw.toLowerCase().replace(/_/g, "-");
        const problem = MISTAKES[code]
          ? t("home.notCode", { code, fix: MISTAKES[code] })
          : !LOCALE.test(code)
            ? t("home.useCode")
            : available && !available.includes(code)
              ? t("home.noContentIn", { code, list: available.join(", ") })
              : "";
        if (problem) return setError(problem);
        if (!codes.includes(code)) codes.push(code);
      }
      const list = codes.length ? codes : [start];
      setLocales(list);
      setDef(list.includes(start) ? start : list[0]);
      next();
    },
    // On: the country's cards, which were not in the flow yet. Off: past them.
    geo: (a) => {
      const on = a.selected[0] === t("maps.geoYes");
      setGeoAsked(true);
      if (on !== Boolean(geoPages)) toggleGeo(on);
      setError("");
      setStage(on ? (geoFound === "OTHER" ? "geoCountry" : "geoArea") : (flow.slice(at + 1).find((s) => !s.startsWith("geo")) ?? "confirm"));
    },
    // A country typed in by its code or name; one without its own levels is OTHER.
    geoCountry: (a) => {
      const typed = a.custom.trim().toLowerCase();
      const code = selectedValues(questions.geoCountry!, a)[0] ?? countryCode(typed) ?? COUNTRY_CODES.find((c) => regionName(c).toLowerCase() === typed) ?? "OTHER";
      if (code !== geoCountry) pickGeoCountry(code);
      setError("");
      setStage("geoArea");
    },
    // The parent card comes and goes with the level: the next card is picked here.
    geoArea: (a) => {
      const type = selectedValues(questions.geoArea!, a)[0] ?? geoAreaType;
      if (type !== geoAreaType) (setGeoAreaType(type), setGeoParent(""));
      setError("");
      setStage(parentKeyOf(type) ? "geoParent" : "geoPlaces");
    },
    geoParent: (a) => (setGeoParent((a.custom.trim() || a.selected[0] || "").slice(0, 80)), next()),
    geoPlaces: (a) => (setGeoPlaces([...a.selected, ...splitList(a.custom)].join("\n")), next()),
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
      setMade((m) => ({ ...m, [p.id]: { ...m[p.id], state: "creating" } }));
      try {
        const site = await post("/api/templates", { template, owner, name, preview: false, settings: placeSettings(p, p.country || city?.country || ""), business: { ...p, services: servicesOf(p) }, i18n, geoPages: geoPages ? { country: geoCountry, areaType: geoAreaType, ...(geoParent.trim() ? { parent: geoParent.trim() } : {}), places: splitPlaces(geoPlaces) } : false });
        setMade((m) => ({ ...m, [p.id]: { ...m[p.id], state: "done", url: `/${site.owner}/${site.repo}?to=editor`, notes: site.notes } }));
      } catch (e: any) {
        setMade((m) => ({ ...m, [p.id]: { ...m[p.id], state: "failed", error: e.message } }));
      }
    }
  };
  const finished = Object.values(made).length > 0 && Object.values(made).every((m) => m.state === "done" || m.state === "failed");

  const counts = { all: places.length, none: places.filter((p) => !p.website).length, has: places.filter((p) => p.website).length };
  const shown = useMemo(() => places.filter((p) => (filter === "all" ? true : filter === "none" ? !p.website : Boolean(p.website))), [places, filter]);
  const allShown = shown.length > 0 && shown.every((p) => picked.has(p.id));
  const toggle = (ids: string[], on: boolean) => setPicked((s) => new Set(on ? [...s, ...ids] : [...s].filter((id) => !ids.includes(id))));
  const langs = (i18n?.locales ?? [def]).map(languageName).join(", ");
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
    languages: [t("maps.languagesShort"), langs],
    geo: [t("maps.geoQ"), geoPages ? t("maps.geoYes") : t("maps.geoNo")],
    geoCountry: [t("maps.geoCountryQ"), regionName(geoCountry)],
    geoArea: [t("maps.geoAreaQ"), t((geoLevels.find((l) => l.key === geoAreaType)?.labelKey ?? "") as Key)],
    geoParent: [questions.geoParent?.question ?? null, geoParent.trim() || null],
    geoPlaces: [t("maps.geoPlacesQ"), splitPlaces(geoPlaces).join(", ") || t("maps.geoPlacesAuto")],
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

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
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
              loading={stage === "services" ? suggested?.busy : isOwn(stage) && ownTip(stage)?.busy}
              onSubmit={(a) => answered[stage]?.(a[0])}
              onBack={back}
              onDismiss={() => restart("")}
              onCustomChange={stage === "city" ? (_, v) => (setWhere(v), setError("")) : undefined}
              title={stage === "city" ? t("maps.finding", { what: first }) : t("maps.fewQuestions")}
              subtitle={t("maps.subtitle")}
            />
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
                <ul className="bg-card divide-y rounded-xl border">
                  {selected.map((p) => {
                    const m = made[p.id];
                    return (
                      <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                        {m?.state === "done" ? <Check className="size-4 text-emerald-600" /> : m?.state === "failed" ? <X className="text-destructive size-4" /> : m?.state === "creating" ? <Loader2 className="size-4 animate-spin" /> : <span className="bg-muted size-4 rounded-full" />}
                        <span className="min-w-0 truncate font-medium">{p.title}</span>
                        <span className="text-muted-foreground truncate text-xs">
                          {owner}/{m?.name}
                        </span>
                        {m?.state === "creating" && <span className="text-muted-foreground text-xs">{t("maps.writing")}</span>}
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
          <div ref={end} />
        </div>
      </div>
      <div className="mx-auto w-full max-w-3xl p-4 pt-0">{box(false)}</div>
    </div>
  );
}
