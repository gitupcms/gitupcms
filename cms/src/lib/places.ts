import { getCitiesOfState, getStatesOfCountry } from "@countrystatecity/countries";
import { COUNTRY_CODES, type CountryCode } from "./areas.ts";

/** Server only: the countries-states-cities data reads its JSON files from node_modules. */
export type GeoState = { code: string; name: string };

const byName = (a: string, b: string) => a.localeCompare(b);

/** A country's states (provinces, Länder…), or null when the code is not one of ours. */
export const statesOf = async (country: string): Promise<GeoState[] | null> => {
  const cc = country.trim().toUpperCase();
  if (cc === "OTHER" || !COUNTRY_CODES.includes(cc as CountryCode)) return null;
  const states = await getStatesOfCountry(cc);
  return states.map((s) => ({ code: s.iso2, name: s.native || s.name })).sort((a, b) => byName(a.name, b.name));
};

/** The cities (districts, communes…) of one state, sorted and de-duplicated; null for an unknown country or state. */
export const citiesOf = async (country: string, state: string): Promise<string[] | null> => {
  const states = await statesOf(country);
  if (!states?.some((s) => s.code === state)) return null;
  const cities = await getCitiesOfState(country.trim().toUpperCase(), state);
  return [...new Set(cities.map((c) => c.native || c.name))].sort(byName);
};
