// Builds src/lib/gb-places.json: places from GeoNames (CC-BY 4.0, https://www.geonames.org) for the UK areas where
// the countries-states-cities data has two places or fewer (Liverpool, Coventry…).
// Usage: node scripts/gb-places.mjs <dir with GB.txt and admin2Codes.txt from download.geonames.org/export/dump>
import { getCitiesOfState, getStatesOfCountry } from "@countrystatecity/countries";
import { readFileSync, writeFileSync } from "node:fs";

const dir = process.argv[2];
const norm = (x) => x.toLowerCase().replace(/^(city of |royal borough of |london borough of )/, "").replace(/,? city( of)?$/, "").replace(/&/g, "and").replace(/[^a-z]/g, "");
const admin2 = {};
for (const line of readFileSync(`${dir}/admin2Codes.txt`, "utf8").split("\n")) {
  const [code, , ascii] = line.split("\t");
  if (code?.startsWith("GB.")) admin2[norm(ascii)] = code;
}
const places = {};
for (const r of readFileSync(`${dir}/GB.txt`, "utf8").split("\n").map((l) => l.split("\t"))) {
  // Populated places and their sections; not historical (PPLH) or abandoned (PPLQ) ones.
  if (r[6] !== "P" || !/^PPL(X|A\d?)?$/.test(r[7])) continue;
  (places[`GB.${r[10]}.${r[11]}`] ??= new Set()).add(r[1]);
}
const out = {};
for (const s of await getStatesOfCountry("GB")) {
  if ((await getCitiesOfState("GB", s.iso2)).length > 2) continue;
  const found = places[admin2[norm(s.name)]];
  if (found) out[s.iso2] = [...found].sort((a, b) => a.localeCompare(b));
}
writeFileSync(new URL("../src/lib/gb-places.json", import.meta.url), JSON.stringify(out) + "\n");
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])));
