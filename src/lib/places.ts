import { getCitiesOfState, getStatesOfCountry } from "@countrystatecity/countries";
import { COUNTRY_CODES, type CountryCode } from "./areas.ts";
// GeoNames places (CC-BY 4.0) for UK areas the data above leaves (almost) empty; built by scripts/gb-places.mjs.
import gbPlaces from "./gb-places.json" with { type: "json" };

/** Server only: the countries-states-cities data reads its JSON files from node_modules. */
export type GeoState = { code: string; name: string };

const byName = (a: string, b: string) => a.localeCompare(b);
const nameOf = (s: { name: string; native?: string | null }) => s.native || s.name;

// The data lists the 32 London boroughs as states of their own and London (LND) with only "City of London":
// show them as the places of London instead.
const LONDON = "LND";
const isBorough = (s: { type?: string | null }) => s.type === "london borough";
// England, Scotland, Wales and Northern Ireland are rows too, with no places: their councils and districts are listed one by one.
const isNation = (s: { country_code?: string; type?: string | null }) => s.country_code === "GB" && (s.type === "country" || s.type === "province");

/** A country's states (provinces, Länder…), or null when the code is not one of ours. */
export const statesOf = async (country: string): Promise<GeoState[] | null> => {
  const cc = country.trim().toUpperCase();
  if (cc === "OTHER" || !COUNTRY_CODES.includes(cc as CountryCode)) return null;
  const states = await getStatesOfCountry(cc);
  return states.filter((s) => !isBorough(s) && !isNation(s)).map((s) => ({ code: s.iso2, name: nameOf(s) })).sort((a, b) => byName(a.name, b.name));
};

/** The cities (districts, communes…) of one state, sorted and de-duplicated; null for an unknown country or state. */
export const citiesOf = async (country: string, state: string): Promise<string[] | null> => {
  const states = await statesOf(country);
  if (!states?.some((s) => s.code === state)) return null;
  const cc = country.trim().toUpperCase();
  const cities = (await getCitiesOfState(cc, state)).map(nameOf);
  if (cc === "GB") cities.push(...((gbPlaces as Record<string, string[]>)[state] ?? []));
  if (cc === "GB" && state === LONDON) cities.push(...(await getStatesOfCountry(cc)).filter(isBorough).map(nameOf));
  return [...new Set(cities)].sort(byName);
};
