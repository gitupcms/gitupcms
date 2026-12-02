/**
 * The places a site's location pages can be about, and the area levels each country uses.
 * One table for the template dialog, both Maps flows, the API and the file generator; no Node imports,
 * so the client components and the Astro script can import it too.
 */

export type AreaKind = "state" | "city" | "area";
export type AreaLevel = {
  /** Stored in the page frontmatter, e.g. `ilce`. */
  key: string;
  /** i18n key of the label shown to the admin (each country names its own levels). */
  labelKey: string;
  /** English name for the AI prompt. */
  name: string;
  /** JSON-LD `areaServed` type. */
  kind: AreaKind;
};
export type AreaCountry = { code: string; levels: AreaLevel[] };

const level = (country: string, key: string, name: string, kind: AreaKind): AreaLevel => ({
  key,
  labelKey: `area.${country}.${key}`,
  name,
  kind,
});

/** In the order the dialog lists them. `OTHER` is the fallback for a country without its own levels. */
export const COUNTRY_CODES = ["TR", "US", "GB", "DE", "AT", "CH", "FR", "BE", "ES", "MX", "IT", "PT", "BR", "OTHER"] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];

export const AREA_COUNTRIES: Record<string, AreaLevel[]> = {
  TR: [level("TR", "il", "province", "state"), level("TR", "ilce", "district", "city"), level("TR", "mahalle", "neighbourhood", "area")],
  US: [level("US", "state", "state", "state"), level("US", "county", "county", "area"), level("US", "city", "city", "city")],
  GB: [level("GB", "county", "county", "state"), level("GB", "city", "city or town", "city"), level("GB", "borough", "borough", "area")],
  DE: [level("DE", "bundesland", "state", "state"), level("DE", "landkreis", "district", "area"), level("DE", "stadt", "city or municipality", "city")],
  AT: [level("AT", "bundesland", "state", "state"), level("AT", "landkreis", "district", "area"), level("AT", "stadt", "city or municipality", "city")],
  CH: [level("CH", "kanton", "canton", "state"), level("CH", "gemeinde", "municipality", "city")],
  FR: [level("FR", "region", "region", "state"), level("FR", "departement", "department", "area"), level("FR", "commune", "commune", "city")],
  BE: [level("BE", "region", "region", "state"), level("BE", "departement", "department", "area"), level("BE", "commune", "commune", "city")],
  ES: [level("ES", "comunidad", "autonomous community", "state"), level("ES", "provincia", "province", "area"), level("ES", "municipio", "municipality", "city")],
  MX: [level("MX", "estado", "state", "state"), level("MX", "municipio", "municipality", "city")],
  IT: [level("IT", "regione", "region", "state"), level("IT", "provincia", "province", "area"), level("IT", "comune", "municipality", "city")],
  PT: [level("PT", "distrito", "district", "state"), level("PT", "concelho", "municipality", "area"), level("PT", "freguesia", "parish", "area")],
  BR: [level("BR", "estado", "state", "state"), level("BR", "municipio", "municipality", "city")],
  OTHER: [level("OTHER", "region", "region", "state"), level("OTHER", "city", "city", "city"), level("OTHER", "district", "district", "area")],
};

export const isCountry = (value: unknown): value is CountryCode => typeof value === "string" && COUNTRY_CODES.includes(value.toUpperCase() as CountryCode);

export const countryCode = (value: unknown): CountryCode | null => (typeof value === "string" && value.trim().toUpperCase() === "OTHER" ? "OTHER" : isCountry(value) ? (String(value).trim().toUpperCase() as CountryCode) : null);

export const levelsFor = (country: string | null | undefined): AreaLevel[] => AREA_COUNTRIES[country?.toUpperCase() ?? ""] ?? AREA_COUNTRIES.OTHER;

/** The level the dialog opens on: the middle one (İlçe for TR, County for US…), else the deeper one. */
export const defaultAreaType = (country: string | null | undefined) => {
  const levels = levelsFor(country);
  return levels[Math.min(1, levels.length - 1)].key;
};

export const areaLevel = (country: string | null | undefined, key: string | null | undefined): AreaLevel | null =>
  levelsFor(country).find((l) => l.key === key) ?? null;

/** States for a country's top level; city, town, commune, municipality… for its city level. */
export const areaServedType = (areaType: string | null | undefined, country?: string | null): "State" | "City" | "AdministrativeArea" => {
  if (areaType === "county" && country?.toUpperCase() === "GB") return "State";
  const found = levelsFor(country).find((l) => l.key === areaType);
  return found?.kind === "state" ? "State" : found?.kind === "city" ? "City" : "AdministrativeArea";
};

/** The places the admin's language uses, for the default country of a template locale. */
export const LOCALE_COUNTRY: Record<string, CountryCode> = { tr: "TR", en: "US", "en-gb": "GB", de: "DE", fr: "FR", es: "ES", it: "IT", pt: "PT", "pt-br": "BR" };
export const countryForLocale = (locale: string | null | undefined): CountryCode => LOCALE_COUNTRY[(locale ?? "").toLowerCase()] ?? "OTHER";

/** Example places per country and level, one per line: what the textarea shows before the owner types. */
const EXAMPLES: Record<string, Record<string, string[]>> = {
  TR: { il: ["İstanbul", "Ankara", "İzmir"], ilce: ["Kadıköy", "Üsküdar", "Ataşehir"], mahalle: ["Caferağa", "Koşuyolu", "Acıbadem"] },
  US: { state: ["California", "Texas", "New York"], county: ["King County", "Cook County", "Miami-Dade County"], city: ["Seattle", "Chicago", "Miami"] },
  GB: { county: ["Kent", "Surrey", "Essex"], city: ["Canterbury", "Guildford", "Chelmsford"], borough: ["Camden", "Hackney", "Islington"] },
  DE: { bundesland: ["Bayern", "Nordrhein-Westfalen", "Hessen"], landkreis: ["Landkreis München", "Rhein-Neckar-Kreis", "Kreis Steinfurt"], stadt: ["München", "Köln", "Leipzig"] },
  AT: { bundesland: ["Oberösterreich", "Steiermark", "Tirol"], landkreis: ["Bezirk Linz-Land", "Bezirk Graz-Umgebung", "Bezirk Kufstein"], stadt: ["Linz", "Graz", "Innsbruck"] },
  CH: { kanton: ["Zürich", "Bern", "Luzern"], gemeinde: ["Zürich", "Winterthur", "Luzern"] },
  FR: { region: ["Île-de-France", "Occitanie", "Auvergne-Rhône-Alpes"], departement: ["Hauts-de-Seine", "Rhône", "Bas-Rhin"], commune: ["Boulogne-Billancourt", "Lyon", "Strasbourg"] },
  BE: { region: ["Flandre", "Wallonie", "Bruxelles"], departement: ["Anvers", "Liège", "Brabant flamand"], commune: ["Anvers", "Liège", "Gand"] },
  ES: { comunidad: ["Andalucía", "Cataluña", "Comunidad de Madrid"], provincia: ["Sevilla", "Barcelona", "Madrid"], municipio: ["Sevilla", "Barcelona", "Getafe"] },
  MX: { estado: ["Jalisco", "Nuevo León", "Puebla"], municipio: ["Guadalajara", "Monterrey", "Puebla"] },
  IT: { regione: ["Lombardia", "Lazio", "Toscana"], provincia: ["Milano", "Roma", "Firenze"], comune: ["Milano", "Roma", "Firenze"] },
  PT: { distrito: ["Lisboa", "Porto", "Faro"], concelho: ["Sintra", "Cascais", "Matosinhos"], freguesia: ["Alvalade", "Belém", "Cedofeita"] },
  BR: { estado: ["São Paulo", "Rio de Janeiro", "Minas Gerais"], municipio: ["São Paulo", "Campinas", "Niterói"] },
  OTHER: { region: ["North", "South", "West"], city: ["Springfield", "Riverside", "Fairview"], district: ["Downtown", "Northside", "Old Town"] },
};

export const placeExamples = (country: string | null | undefined, areaType: string | null | undefined) =>
  (EXAMPLES[country?.toUpperCase() ?? ""] ?? EXAMPLES.OTHER)[areaType ?? ""] ?? [];

/** ASCII lowercase dash form: ı→i, ş→s, ğ→g, ü→u, ö→o, ç→c, accents stripped. */
export const slugifyPlace = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[âàáäãå]/g, "a")
    .replace(/[îìíï]/g, "i")
    .replace(/[ûùú]/g, "u")
    .replace(/[êèéë]/g, "e")
    .replace(/[ôòóõ]/g, "o")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

/** Trimmed, empty lines dropped, duplicates removed (case-insensitive), at most 30. */
export const normalizePlaces = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const places: string[] = [];
  for (const raw of value) {
    if (typeof raw !== "string") continue;
    const place = raw.trim().slice(0, 80);
    if (!place || seen.has(place.toLowerCase())) continue;
    seen.add(place.toLowerCase());
    places.push(place);
    if (places.length === 30) break;
  }
  return places;
};

/** A textarea value, one place per line, trimmed and de-duplicated. */
export const splitPlaces = (text: string): string[] => normalizePlaces(text.split(/\r?\n/));

export type GeoPages = { country: CountryCode; areaType: string; parent?: string; places: string[] };

/** The old checkbox sent `true`; `false`/missing means no location pages. */
export type GeoPagesChoice = false | true | GeoPages;

/** Boundary validation for the API and the file generator. Countries and area types are keys from the table above. */
export const parseGeoPages = (value: unknown): { value: GeoPagesChoice } | { error: string } => {
  if (value === undefined || value === null || value === false) return { value: false };
  if (value === true) return { value: true };
  if (typeof value !== "object" || Array.isArray(value)) return { error: "Location pages must be false, true or an object with country, areaType and places." };
  const input = value as Record<string, unknown>;
  const country = countryCode(input.country);
  if (!country) return { error: `Unknown country "${String(input.country ?? "")}".` };
  const areaType = typeof input.areaType === "string" ? input.areaType.trim().toLowerCase() : "";
  if (!areaLevel(country, areaType)) return { error: `Unknown area type "${String(input.areaType ?? "")}" for ${country}.` };
  if (input.parent !== undefined && input.parent !== null && typeof input.parent !== "string") return { error: "The parent area must be text." };
  const parent = typeof input.parent === "string" ? input.parent.trim() : "";
  if (parent.length > 80) return { error: "The parent area must be 80 characters or fewer." };
  if (input.places !== undefined && !Array.isArray(input.places)) return { error: "Places must be a list." };
  const raw: unknown[] = Array.isArray(input.places) ? input.places : [];
  if (raw.length > 30) return { error: "At most 30 places." };
  if (raw.some((p) => typeof p !== "string" || (p as string).trim().length > 80)) return { error: "Each place must be text of 80 characters or fewer." };
  return { value: { country, areaType, parent: parent || undefined, places: normalizePlaces(raw) } };
};
