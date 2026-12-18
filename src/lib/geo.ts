/** Service-area pages are content, not code: a site that doesn't want them starts without the folder. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { areaLevel, normalizeGeoPlaces, slugifyPlace, type GeoPages, type GeoPlace } from "./areas.ts";

/** Drops every list item linking to `/locations/…` (menu and footer links of a site without location pages). */
const withoutLocationLinks = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.filter((v) => !(v && typeof v === "object" && String((v as { href?: unknown }).href ?? "").startsWith("/locations/"))).map(withoutLocationLinks)
    : value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withoutLocationLinks(v)]))
      : value;

/** Keeps the template's `src/content/locations` when `on`; when off removes it and the links to it in `site/*.json` (missing is fine). */
export const dropGeoPages = (dir: string, on: boolean) => {
  if (on) return;
  rmSync(join(dir, "src", "content", "locations"), { recursive: true, force: true });
  const site = join(dir, "src", "content", "site");
  if (!existsSync(site)) return;
  for (const file of readdirSync(site).filter((f) => f.endsWith(".json"))) {
    const raw = readFileSync(join(site, file), "utf8");
    const out = `${JSON.stringify(withoutLocationLinks(JSON.parse(raw)), null, 2)}\n`;
    if (JSON.stringify(JSON.parse(out)) !== JSON.stringify(JSON.parse(raw))) writeFileSync(join(site, file), out);
  }
};

const LOCATIONS = join("src", "content", "locations");

/** The locale folders a template has for location pages (the languages the new site kept). */
export const locationLocales = (dir: string): string[] => {
  const root = join(dir, LOCATIONS);
  return existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];
};

/** Creates `src/content/locations/<locale>/` for each of the site's languages (folders already there stay as they are). */
export const addLocationLocales = (dir: string, locales: string[]) => {
  for (const locale of locales.filter((l) => /^[\w-]+$/.test(l))) mkdirSync(join(dir, LOCATIONS, locale), { recursive: true });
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

type PageCopy = { title: string; description: string; tldr: string; question: string; answer: string; body: string };

/**
 * Starter text for a draft area page, in the language of its folder. `{place}` is the area,
 * `{where}` the area with its parent, `{level}` the area kind (English only; the others say "area").
 * Turkish avoids case suffixes on the name, which would need vowel harmony.
 */
const PAGE_COPY: Record<string, PageCopy> = {
  en: {
    title: "Services in {place}",
    description: "Services for customers in {where}.",
    tldr: "We serve {where}.",
    question: "What do you offer in {place}?",
    answer: "We serve customers in {where}.",
    body: "This page is a draft for {where}. Write why the business serves this {level}, the directions from a landmark there, and the local organisations it works with.",
  },
  tr: {
    title: "{place} bölgesindeki hizmetlerimiz",
    description: "{where} bölgesindeki müşterilerimize sunduğumuz hizmetler.",
    tldr: "{where} bölgesine hizmet veriyoruz.",
    question: "{place} bölgesinde neler sunuyorsunuz?",
    answer: "{where} bölgesindeki müşterilerimize hizmet veriyoruz.",
    body: "Bu sayfa {where} için bir taslak. İşletmenin bu bölgeye neden hizmet verdiğini, oradaki bilinen bir noktadan yol tarifini ve birlikte çalıştığı yerel kuruluşları yazın.",
  },
  de: {
    title: "Leistungen in {place}",
    description: "Leistungen für Kunden in {where}.",
    tldr: "Wir sind in {where} für Sie da.",
    question: "Was bieten Sie in {place} an?",
    answer: "Wir betreuen Kunden in {where}.",
    body: "Diese Seite ist ein Entwurf für {where}. Schreiben Sie, warum das Unternehmen diese Gegend bedient, den Weg von einem bekannten Ort dort und mit welchen lokalen Organisationen es zusammenarbeitet.",
  },
  fr: {
    title: "Nos services à {place}",
    description: "Services pour les clients à {where}.",
    tldr: "Nous intervenons à {where}.",
    question: "Que proposez-vous à {place} ?",
    answer: "Nous servons les clients à {where}.",
    body: "Cette page est un brouillon pour {where}. Expliquez pourquoi l'entreprise dessert ce secteur, l'itinéraire depuis un lieu connu et les organisations locales avec lesquelles elle travaille.",
  },
  es: {
    title: "Servicios en {place}",
    description: "Servicios para clientes en {where}.",
    tldr: "Damos servicio en {where}.",
    question: "¿Qué ofrecéis en {place}?",
    answer: "Atendemos a clientes en {where}.",
    body: "Esta página es un borrador para {where}. Escribe por qué la empresa da servicio en esta zona, cómo llegar desde un lugar conocido y con qué organizaciones locales trabaja.",
  },
  pt: {
    title: "Serviços em {place}",
    description: "Serviços para clientes em {where}.",
    tldr: "Atendemos {where}.",
    question: "O que oferecem em {place}?",
    answer: "Atendemos clientes em {where}.",
    body: "Esta página é um rascunho para {where}. Escreva por que a empresa atende esta zona, como chegar a partir de um local conhecido e com que organizações locais trabalha.",
  },
  it: {
    title: "Servizi a {place}",
    description: "Servizi per i clienti a {where}.",
    tldr: "Serviamo {where}.",
    question: "Cosa offrite a {place}?",
    answer: "Serviamo i clienti a {where}.",
    body: "Questa pagina è una bozza per {where}. Scrivi perché l'azienda serve questa zona, come arrivarci da un luogo noto e con quali organizzazioni locali collabora.",
  },
  ar: {
    title: "خدماتنا في {place}",
    description: "خدمات للعملاء في {where}.",
    tldr: "نخدم {where}.",
    question: "ماذا تقدمون في {place}؟",
    answer: "نخدم العملاء في {where}.",
    body: "هذه الصفحة مسودة لـ {where}. اكتب لماذا تخدم الشركة هذه المنطقة، وطريق الوصول من معلم معروف فيها، والجهات المحلية التي تعمل معها.",
  },
};

export const pageCopy = (locale: string): PageCopy => PAGE_COPY[locale.toLowerCase().split(/[-_]/)[0]] ?? PAGE_COPY.en;

const page = ({ name: place, parent }: GeoPlace, order: number, geo: GeoPages, locale = "en") => {
  const level = areaLevel(geo.country, geo.areaType);
  const where = parent ? `${place}, ${parent}` : place;
  const copy = pageCopy(locale);
  const fill = (text: string) => text.replaceAll("{place}", place).replaceAll("{where}", where).replaceAll("{level}", level?.name ?? "area");
  const lines = [
    "---",
    `title: ${JSON.stringify(fill(copy.title))}`,
    `description: ${JSON.stringify(fill(copy.description))}`,
    `place: ${JSON.stringify(place)}`,
    `tldr: ${JSON.stringify(fill(copy.tldr))}`,
    `order: ${order}`,
    `areaType: ${geo.areaType}`,
    ...(parent ? [`parent: ${JSON.stringify(parent)}`] : []),
    `country: ${geo.country}`,
    "draft: true",
    "faqs:",
    `  - question: ${JSON.stringify(fill(copy.question))}`,
    `    answer: ${JSON.stringify(fill(copy.answer))}`,
    "---",
    "",
    fill(copy.body),
    "",
  ];
  return lines.join("\n");
};

/**
 * Replaces the template's sample pages with one draft page per place, in every locale folder the
 * template has left after the language pick. Returns the files it wrote. `keep` (pages added to a built
 * site): the pages already there stay, a place whose file exists is skipped, the new ones are ordered after them.
 */
export const writeLocationPages = (dir: string, geo: GeoPages, { keep = false }: { keep?: boolean } = {}): string[] => {
  const root = join(dir, LOCATIONS);
  if (!existsSync(root) || !geo.places.length) return [];
  const places = uniqueSlugs(normalizeGeoPlaces(geo.places));
  const written: string[] = [];
  for (const locale of locationLocales(dir)) {
    const localeDir = join(root, locale);
    const existing = readdirSync(localeDir).filter((file) => file.endsWith(".md"));
    if (!keep) for (const file of existing) rmSync(join(localeDir, file), { force: true });
    let order = keep ? existing.length : 0;
    for (const { place, slug } of places) {
      const file = join(localeDir, `${slug}.md`);
      if (keep && existsSync(file)) continue;
      writeFileSync(file, page(place, ++order, geo, locale));
      written.push(file);
    }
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
