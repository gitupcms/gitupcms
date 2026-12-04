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
  /** Which list the countries-states-cities data has for this level: its states, or the cities of one state. */
  data?: "state" | "city";
};
export type AreaCountry = { code: string; levels: AreaLevel[] };

const level = (country: string, key: string, name: string, kind: AreaKind, data?: "state" | "city"): AreaLevel => ({
  key,
  labelKey: `area.${country}.${key}`,
  name,
  kind,
  ...(data ? { data } : {}),
});

/** Sorted; `OTHER` (last) is the fallback. Sovereign countries where en, de, fr, es, pt, it, tr or ar is an official language (CLDR territoryInfo); dependent territories left out. */
export const COUNTRY_CODES = [
  "AE", "AG", "AO", "AR", "AT", "AU", "BB", "BE", "BF", "BH", "BI", "BJ", "BO", "BR", "BS", "BW", "BZ", "CA", "CD", "CF", "CG", "CH", "CI", "CL", "CM", "CO", "CR", "CU", "CV", "CY",
  "DE", "DJ", "DM", "DO", "DZ", "EC", "EG", "ER", "ES", "FJ", "FM", "FR", "GA", "GB", "GD", "GH", "GM", "GN", "GQ", "GT", "GW", "GY", "HN", "HT", "IE", "IN", "IQ", "IT", "JM", "JO",
  "KE", "KI", "KM", "KN", "KW", "LB", "LC", "LI", "LR", "LS", "LU", "LY", "MA", "MC", "MG", "MH", "ML", "MR", "MT", "MU", "MW", "MX", "MZ", "NA", "NE", "NG", "NI", "NR", "NZ", "OM",
  "PA", "PE", "PG", "PH", "PK", "PS", "PT", "PW", "PY", "QA", "RW", "SA", "SB", "SC", "SD", "SG", "SL", "SM", "SN", "SO", "SS", "ST", "SV", "SY", "SZ", "TD", "TG", "TL", "TN", "TO",
  "TR", "TT", "TV", "TZ", "UG", "US", "UY", "VA", "VC", "VE", "VU", "WS", "YE", "ZA", "ZM", "ZW", "OTHER",
] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];

/** Countries with their own levels; every other country uses `OTHER`'s (see `levelsFor`). */
export const AREA_COUNTRIES: Record<string, AreaLevel[]> = {
  TR: [level("TR", "il", "province", "state", "state"), level("TR", "ilce", "district", "city", "city"), level("TR", "mahalle", "neighbourhood", "area")],
  US: [level("US", "state", "state", "state", "state"), level("US", "county", "county", "area"), level("US", "city", "city", "city", "city")],
  GB: [level("GB", "county", "county", "state", "state"), level("GB", "city", "city or town", "city", "city"), level("GB", "borough", "borough", "area")],
  DE: [level("DE", "bundesland", "state", "state", "state"), level("DE", "landkreis", "district", "area"), level("DE", "stadt", "city or municipality", "city", "city")],
  AT: [level("AT", "bundesland", "state", "state", "state"), level("AT", "landkreis", "district", "area"), level("AT", "stadt", "city or municipality", "city", "city")],
  CH: [level("CH", "kanton", "canton", "state", "state"), level("CH", "gemeinde", "municipality", "city", "city")],
  FR: [level("FR", "region", "region", "state", "state"), level("FR", "departement", "department", "area"), level("FR", "commune", "commune", "city", "city")],
  BE: [level("BE", "region", "region", "state", "state"), level("BE", "departement", "department", "area"), level("BE", "commune", "commune", "city", "city")],
  ES: [level("ES", "comunidad", "autonomous community", "state", "state"), level("ES", "provincia", "province", "area"), level("ES", "municipio", "municipality", "city", "city")],
  MX: [level("MX", "estado", "state", "state", "state"), level("MX", "municipio", "municipality", "city", "city")],
  IT: [level("IT", "regione", "region", "state", "state"), level("IT", "provincia", "province", "area"), level("IT", "comune", "municipality", "city", "city")],
  PT: [level("PT", "distrito", "district", "state", "state"), level("PT", "concelho", "municipality", "area", "city"), level("PT", "freguesia", "parish", "area")],
  BR: [level("BR", "estado", "state", "state", "state"), level("BR", "municipio", "municipality", "city", "city")],
  OTHER: [level("OTHER", "region", "region", "state", "state"), level("OTHER", "city", "city", "city", "city"), level("OTHER", "district", "district", "area")],
};

export const isCountry = (value: unknown): value is CountryCode => typeof value === "string" && COUNTRY_CODES.includes(value.toUpperCase() as CountryCode);

export const countryCode = (value: unknown): CountryCode | null => (typeof value === "string" && value.trim().toUpperCase() === "OTHER" ? "OTHER" : isCountry(value) ? (String(value).trim().toUpperCase() as CountryCode) : null);

export const levelsFor = (country: string | null | undefined): AreaLevel[] => AREA_COUNTRIES[country?.toUpperCase() ?? ""] ?? AREA_COUNTRIES.OTHER;

/** The level the dialog opens on: the one with a city list (İlçe for TR, City for US…). */
export const defaultAreaType = (country: string | null | undefined) => {
  const levels = levelsFor(country);
  return (levels.find((l) => l.data === "city") ?? levels[levels.length - 1]).key;
};

/** Most places one copy makes pages for. */
export const MAX_PLACES = 100;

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

/** Trimmed, empty lines dropped, duplicates removed (case-insensitive), at most MAX_PLACES. */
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
    if (places.length === MAX_PLACES) break;
  }
  return places;
};

/** A textarea value, one place per line, trimmed and de-duplicated. */
export const splitPlaces = (text: string): string[] => normalizePlaces(text.split(/\r?\n/));

/** One place and the area it is in (the province of a district, the county of a town). */
export type GeoPlace = { name: string; parent?: string };

/** Strings (old shape) take `parent`; trimmed, empty names dropped, de-duplicated by name + parent (case-insensitive), at most MAX_PLACES. */
export const normalizeGeoPlaces = (value: unknown, parent?: string): GeoPlace[] => {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const places: GeoPlace[] = [];
  for (const raw of value) {
    const item = typeof raw === "string" ? { name: raw, parent } : raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
    if (!item || typeof item.name !== "string") continue;
    const name = item.name.trim().slice(0, 80);
    const where = typeof item.parent === "string" ? item.parent.trim().slice(0, 80) : "";
    const key = `${name.toLowerCase()}\n${where.toLowerCase()}`;
    if (!name || seen.has(key)) continue;
    seen.add(key);
    places.push(where ? { name, parent: where } : { name });
    if (places.length === MAX_PLACES) break;
  }
  return places;
};

export type GeoPages = { country: CountryCode; areaType: string; parent?: string; places: GeoPlace[] };

/** A location picker's answer as the API's geoPages (as /sites sends it): plain names, or each name with the state it was picked under. */
export const geoPagesBody = (country: string, areaType: string, places: (string | { parent: string; names: string[] })[], parent = "") => ({
  country,
  areaType,
  ...(parent.trim() ? { parent: parent.trim() } : {}),
  places: places.flatMap((p): (string | GeoPlace)[] => (typeof p === "string" ? [p] : p.names.map((name) => ({ name, parent: p.parent })))),
});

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
  if (raw.length > MAX_PLACES) return { error: `At most ${MAX_PLACES} places.` };
  const short = (text: unknown) => typeof text === "string" && text.trim().length <= 80;
  const valid = (p: unknown) =>
    typeof p === "string"
      ? short(p)
      : !!p && typeof p === "object" && !Array.isArray(p) && short((p as GeoPlace).name) && ((p as GeoPlace).parent === undefined || short((p as GeoPlace).parent));
  if (!raw.every(valid)) return { error: "Each place must be text (or a name and parent) of 80 characters or fewer." };
  return { value: { country, areaType, parent: parent || undefined, places: normalizeGeoPlaces(raw, parent || undefined) } };
};
