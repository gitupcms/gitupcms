/** Service-area pages are content, not code: a site that doesn't want them starts without the folder. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { areaLevel, normalizeGeoPlaces, slugifyPlace, type GeoPages, type GeoPlace } from "./areas.ts";

/** Keeps the template's `src/content/locations` when `on`, removes it when off (missing is fine). */
export const dropGeoPages = (dir: string, on: boolean) =>
  on ? undefined : rmSync(join(dir, "src", "content", "locations"), { recursive: true, force: true });

const LOCATIONS = join("src", "content", "locations");

/** The locale folders a template has for location pages (the languages the new site kept). */
export const locationLocales = (dir: string): string[] => {
  const root = join(dir, LOCATIONS);
  return existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];
};

/** Same name in two parents: the second gets the parent in its slug (`newtown-kent`), then a number. */
const uniqueSlugs = (places: GeoPlace[]) => {
  const used = new Set<string>();
  return places.map((place) => {
    let base = slugifyPlace(place.name) || "location";
    if (used.has(base) && place.parent) base = `${base}-${slugifyPlace(place.parent)}`;
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    return { place, slug };
  });
};

const page = ({ name: place, parent }: GeoPlace, order: number, geo: GeoPages) => {
  const level = areaLevel(geo.country, geo.areaType);
  const where = parent ? `${place}, ${parent}` : place;
  const lines = [
    "---",
    `title: ${JSON.stringify(`Services in ${place}`)}`,
    `description: ${JSON.stringify(`Services for customers in ${where}.`)}`,
    `place: ${JSON.stringify(place)}`,
    `tldr: ${JSON.stringify(`We serve ${where}.`)}`,
    `order: ${order}`,
    `areaType: ${geo.areaType}`,
    ...(parent ? [`parent: ${JSON.stringify(parent)}`] : []),
    `country: ${geo.country}`,
    "draft: true",
    "faqs:",
    `  - question: ${JSON.stringify(`What do you offer in ${place}?`)}`,
    `    answer: ${JSON.stringify(`We serve customers in ${where}.`)}`,
    "---",
    "",
    `This page is a draft for ${where}. Write why the business serves this ${level?.name ?? "area"}, the directions from a landmark there, and the local organisations it works with.`,
    "",
  ];
  return lines.join("\n");
};

/**
 * Replaces the template's sample pages with one draft page per place, in every locale folder the
 * template has left after the language pick. Returns the files it wrote.
 */
export const writeLocationPages = (dir: string, geo: GeoPages): string[] => {
  const root = join(dir, LOCATIONS);
  if (!existsSync(root) || !geo.places.length) return [];
  const places = uniqueSlugs(normalizeGeoPlaces(geo.places));
  const written: string[] = [];
  for (const locale of locationLocales(dir)) {
    const localeDir = join(root, locale);
    for (const file of readdirSync(localeDir)) if (file.endsWith(".md")) rmSync(join(localeDir, file), { force: true });
    mkdirSync(localeDir, { recursive: true });
    places.forEach(({ place, slug }, index) => {
      const file = join(localeDir, `${slug}.md`);
      writeFileSync(file, page(place, index + 1, geo));
      written.push(file);
    });
  }
  return written;
};

/** True when at least one location page is still a draft (the AI could not write it). */
export const hasDraftLocations = (dir: string): boolean => {
  const root = join(dir, LOCATIONS);
  if (!existsSync(root)) return false;
  return locationLocales(dir).some((locale) =>
    readdirSync(join(root, locale))
      .filter((file) => file.endsWith(".md"))
      .some((file) => /^draft:\s*true\s*$/m.test(readFileSync(join(root, locale, file), "utf8").match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "")),
  );
};
