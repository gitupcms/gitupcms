/**
 * Google Maps → client site: rewrites a template's copy (site texts, services, blog posts) for one real
 * business with AI, and puts the business's own Google reviews in the testimonials.
 * Works on templates laid out like astro-tailwind-business-starter: src/content/site/<locale>.json and
 * src/content/<collection>/<locale>/*.md.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { aiEnabled, complete } from "./ai.ts";
import { areaLevel, normalizePlaces, type GeoPages } from "./areas.ts";
import { hasDraftLocations, locationLocales } from "./geo.ts";
import type { Review } from "./place.ts";
import { isPostFile } from "./seo/skills.ts";
import { copyValues, frontmatterValue, readSubs, renamePosts, renameServices, syncNavigation, writeSubs, writeValue } from "./servicemenu.ts";

export type Business = {
  name: string;
  category: string;
  address: string;
  rating: string;
  reviews: string;
  userReviews: Review[];
  /** Every Google category of the business: what it does, the base for the site's services. */
  categories?: string[];
  /** The services the site should offer (Google categories, or the list the user pasted). */
  services?: string[];
  /** The owner's own description on Google. */
  description?: string;
  /** Typed in by its owner (no Google listing): the prompts do not mention Google. */
  manual?: boolean;
  /** An existing site rewritten for a new business: its testimonials may be real, so they stay. */
  keepReviews?: boolean;
  /** Service name (one of `services`) → its sub-services, as the owner picked them: written as the page's `subs`, never changed by the AI. */
  subServices?: Record<string, string[]>;
};

const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};

/** Same keys, nesting, value types and array lengths; `skip` paths may differ. */
export const sameShape = (a: unknown, b: unknown, skip: string[] = [], path = ""): boolean => {
  if (skip.includes(path)) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => sameShape(x, b[i], skip, `${path}[]`));
  if (a && typeof a === "object") {
    if (!b || typeof b !== "object" || Array.isArray(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b as object);
    return ka.length === kb.length && ka.every((k) => k in (b as object) && sameShape((a as any)[k], (b as any)[k], skip, path ? `${path}.${k}` : k));
  }
  return typeof a === typeof b;
};

/** The reviews a site can show: 4 and 5 stars, with text. */
export const goodReviews = (b: Business) => b.userReviews.filter((r) => r.rating >= 4 && r.text.trim());

/** The template's testimonials become the business's Google reviews (none: the section hides). */
export const putReviews = (site: any, b: Business, labels?: { name?: string }[]) => {
  if (!Array.isArray(site?.testimonials?.items) || b.keepReviews) return site;
  site.testimonials.items = goodReviews(b).map((r, i) => ({
    name: labels?.[i]?.name || site.testimonials.source || "Google",
    role: r.when,
    project: b.category,
    quote: r.text,
    rating: r.rating,
  }));
  return site;
};

export const facts = (b: Business) =>
  [
    `Business: ${b.name}`,
    b.category && `Field: ${b.category}`,
    b.services?.length ? `Services it offers (the site's services are these): ${b.services.join(", ")}` : b.categories && b.categories.length > 1 && `Fields it lists${b.manual ? "" : " on Google"}: ${b.categories.join(", ")}`,
    b.description && `Its own description${b.manual ? "" : " on Google"}: ${b.description}`,
    b.address && `Address: ${b.address}`,
    b.rating && `Google rating: ${b.rating} from ${b.reviews || "some"} reviews`,
    goodReviews(b).length && `What customers say on Google:\n${goodReviews(b).map((r) => `- (${r.rating}★) ${r.text}`).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n");

export const RULES = (lang: string, b: Business) => `Write in ${languageName(lang)} (${lang}), natural and plain, as the business would talk to its customers.
Rewrite every text for this business and its field: its services, its customers (patients, guests, clients…), how it works with them. A dental clinic talks about treatments, check-ups and appointments, not projects, quotes or consulting.
Keep each text about as long as the original. Keep link paths, image paths, file names and slugs exactly as they are.
The services the site names are the ones given in the business's ${b.manual ? "details" : "Google details"} (its fields and description); with fewer of them than the template has service pages, split them into the parts a customer would ask for, and never add a service outside that field.
Do not invent facts you were not given: no founding year, years of experience, team size, prices, awards, certificates or patient counts. ${b.manual ? "Where the layout needs numbers, use ones" : "For numbers use the Google rating and review count; where the layout needs other numbers, use ones"} that are not claims about the business (for example 7 days a week, 4 steps).
Answer with the requested JSON only, no code fences.`;

/**
 * Fixes the two ways the AI breaks long JSON: a bare quote inside a text ("Buz "Doktor"") and a stray
 * backslash. A quote counts as a string's end only when `,` `:` `}` or `]` follows it.
 */
export const repairJson = (text: string) => {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString && c === "\\") {
      const next = text[i + 1] ?? "";
      out += /["\\/bfnrtu]/.test(next) ? c + next : "\\\\" + next;
      i++;
    } else if (c === '"') {
      if (!inString) inString = true;
      else if (/^\s*($|[,:}\]])/.test(text.slice(i + 1, i + 20))) inString = false;
      else {
        out += '\\"';
        continue;
      }
      out += c;
    } else out += c;
  }
  return out;
};

const parse = (text: string) => {
  const json = text.replace(/^```\w*\n?|```$/g, "").trim();
  try {
    return JSON.parse(json);
  } catch (e) {
    try {
      return JSON.parse(repairJson(json));
    } catch {
      throw e;
    }
  }
};

/** The country as an AI prompt can name it. */
const countryName = (code: string) => {
  try {
    return code === "OTHER" ? "the business's country" : (new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code);
  } catch {
    return code;
  }
};

/** Location pages need places: when the owner left the list empty, the AI names five near the address. */
export const suggestPlaces = async (b: Business, geo: Omit<GeoPages, "places">): Promise<string[]> => {
  const level = areaLevel(geo.country, geo.areaType);
  const reply = parse(
    await complete(
      `You pick the service areas for one local business's website. Each one gets a location page.
Return JSON only: {"places": ["name", "name", "name", "name", "name"]} with exactly 5 real places.
They must be ${level?.name ?? "places"} in ${countryName(geo.country)} near the business's address${geo.parent ? `, inside ${geo.parent}` : ""}. Use the names local people use, no descriptions and no invented places.
${facts(b)}`,
      `Name 5 ${level?.name ?? "places"} near this business.`,
      { timeoutMs: 60_000 },
    ),
  );
  const places = normalizePlaces(reply?.places).slice(0, 5);
  if (!places.length) throw new Error("the AI named no places");
  return places;
};

/** Top-level sections grouped into parts of about `max` characters of JSON (a bigger section stays whole). */
export const splitTexts = (texts: Record<string, unknown>, max = 8000) => {
  const parts: Record<string, unknown>[] = [];
  let size = Infinity;
  for (const [key, value] of Object.entries(texts)) {
    const n = JSON.stringify(value).length;
    if (size + n > max) parts.push({}), (size = 0);
    parts[parts.length - 1][key] = value;
    size += n;
  }
  return parts;
};

/** What the AI is told about the blog posts it rewrites. The new site's addresses aren't settled yet, so it adds no links. */
export const postPrompt = (rules: string) => `These files are blog posts. They follow the writing rules below; where the rules differ from the instructions above, the rules win: a post may be longer than the original and may end with its questions and answers. Three things stay as said above whatever the rules say: the frontmatter keys, no invented facts, JSON only. Keep the links a post already has and add no new ones: the site's addresses are not settled yet.

Writing rules:
${rules}`;

/** One locale's site texts: same JSON back, testimonials from the reviews. */
const rewriteSite = async (file: string, lang: string, b: Business) => {
  const original = JSON.parse(readFileSync(file, "utf8"));
  const reviews = goodReviews(b).length;
  const system = `You adapt a website template's texts to one real local business. You get the texts as JSON. Return the same JSON: the same keys, nesting, value types and array lengths, only the string values rewritten.
${b.keepReviews ? "testimonials.items: return them unchanged." : b.manual ? "testimonials.items: return an empty array (there are no real reviews yet)." : `testimonials.items: return exactly ${reviews} items whose "name" is how the site should name an anonymous Google reviewer (for example "Google user" in the site's language); the other fields are filled from the real reviews.`}
${RULES(lang, b)}`;
  // A long reply (an existing site's 30+ KB of texts) often comes back as broken JSON, so the sections go in
  // parallel parts; each part gets one retry, told what was wrong.
  const part = async (texts: Record<string, unknown>) => {
    let problem = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const out = parse(await complete(system, `${facts(b)}\n\nTexts:\n${JSON.stringify(texts)}${problem ? `\n\nYour last reply was rejected (${problem}). Return valid JSON only, with every quote inside a string escaped.` : ""}`, { timeoutMs: 240_000 }));
        if (!sameShape(texts, out, ["testimonials.items"])) throw new Error("the AI changed the texts' layout");
        return out;
      } catch (e: any) {
        problem = e.message;
      }
    }
    throw new Error(problem);
  };
  const reply: any = Object.assign({}, ...(await Promise.all(splitTexts(original).map(part))));
  if (b.keepReviews && reply.testimonials) reply.testimonials.items = original.testimonials?.items;
  writeFileSync(file, `${JSON.stringify(putReviews(reply, b, reply.testimonials?.items), null, 2)}\n`);
};

const slug = (t: string) =>
  t.toLowerCase().replace(/ı/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "service";

/** A template has a few service pages; a business that lists more gets one page each (copies of the template's, rewritten after). */
const addServicePages = (dir: string, services: string[] = []) => {
  if (!existsSync(dir)) return;
  const files = readdirSync(dir).filter((f) => f.endsWith(".md")).sort();
  const want = Math.min(services.length, 12);
  for (let i = files.length; i < want; i++) {
    const copy = readFileSync(join(dir, files[i % files.length]), "utf8").replace(/^order:.*$/m, `order: ${i + 1}`);
    writeFileSync(join(dir, `${slug(services[i])}-${i + 1}.md`), copy);
  }
};

/** Frontmatter keys in order, to catch an AI answer that changed the page's shape. */
const frontmatterKeys = (md: string) => md.match(/^---\n([\s\S]*?)\n---/)?.[1].match(/^[\w-]+(?=:)/gm)?.join() ?? null;

const isService = (file: string) => /[\\/]services[\\/][^\\/]+[\\/][^\\/]+\.mdx?$/.test(file);

/**
 * The business service each service page becomes: the i-th page (by file name, the same in every language) is the
 * i-th service; pages beyond the list are left to the AI. Pinned so every language's page is the same service.
 */
export const pinServices = (files: string[], services: string[] = []) =>
  new Map(files.filter(isService).sort((a, b) => a.split(/[\\/]/).pop()!.localeCompare(b.split(/[\\/]/).pop()!)).slice(0, services.length).map((f, i) => [f, services[i]]));

/** The owner's sub-services of `service`, matched loosely (case, spaces). */
export const subsFor = (b: Business, service: string | undefined) => {
  const key = service?.trim().toLowerCase();
  const found = key ? Object.entries(b.subServices ?? {}).find(([name]) => name.trim().toLowerCase() === key) : undefined;
  return found?.[1].length ? found[1] : undefined;
};

/** The default locale's pages of a collection by file name: what each other locale's page of that name must translate. */
const pagesIn = (dir: string): Record<string, string> =>
  existsSync(dir) ? Object.fromEntries(readdirSync(dir).filter((f) => /\.mdx?$/.test(f)).map((f) => [f, readFileSync(join(dir, f), "utf8")])) : {};

/** The page's own `urlSlug`, or none: next to a translation that has one, the AI adds, drops or translates it. */
const keepSlug = (md: string, original: string) => {
  const slug = frontmatterValue(original, "urlSlug");
  return slug === undefined ? md.replace(/^(---\r?\n[\s\S]*?)^urlSlug:.*\r?\n([\s\S]*?^---)/m, "$1$2") : writeValue(md, "urlSlug", slug);
};

const base = (file: string) => file.split(/[\\/]/).pop()!;

/**
 * Checks one AI answer for one locale's entries; a translated service page also takes its twin's icon, image and
 * order. Returns the pages to write, or throws.
 */
export const checkEntries = (files: string[], original: Record<string, string>, reply: Record<string, unknown>, twins: Record<string, string> = {}) =>
  files.map((f, i) => {
    const answer = reply[`${i + 1}.md`];
    const md = typeof answer === "string" ? keepSlug(answer, original[f]) : "";
    if (!md || frontmatterKeys(md) !== frontmatterKeys(original[f])) throw new Error("the AI changed a page's frontmatter");
    const twin = isService(f) ? twins[base(f)] : undefined;
    if (!twin) return md;
    if (readSubs(md).length !== readSubs(twin).length) throw new Error(`the AI changed the sub-services of ${base(f)}`);
    return copyValues(md, twin, ["icon", "image", "order"]);
  });

/**
 * One locale's Markdown entries (services, posts): same files back, rewritten. Locations have their own call below.
 * `twins` (the default locale's service pages, for another locale) decide which service each page is: the page of
 * the same file name is translated, sub-services in the same order.
 */
const rewriteEntries = async (files: string[], lang: string, b: Business, defaultLocale: string, twins: Record<string, string> = {}, rules = "") => {
  if (!files.length) return;
  const twin = (f: string) => (isService(f) ? twins[base(f)] : undefined);
  const pinned = pinServices(files, b.services);
  // The owner's (or the default locale's) sub-services go in before the AI reads the page, so it writes about them.
  for (const f of files) {
    const subs = twin(f) ? readSubs(twin(f)!) : subsFor(b, pinned.get(f));
    if (subs?.length) writeFileSync(f, writeSubs(readFileSync(f, "utf8"), subs));
  }
  const original = Object.fromEntries(files.map((f) => [f, readFileSync(f, "utf8")]));
  const names = Object.fromEntries(files.map((f, i) => [`${i + 1}.md`, original[f]]));
  const withSubs = files.some((f) => isService(f) && /^subs:/m.test(original[f]));
  const assigned = files.flatMap((f, i) => {
    const t = twin(f);
    if (t) return [`${i + 1}.md is the page of "${frontmatterValue(t, "title")}" (write that service in ${languageName(lang)}; its subs are the same ones, translated, in the same order)`];
    return pinned.has(f) ? [`${i + 1}.md is the page of "${pinned.get(f)}"${subsFor(b, pinned.get(f)) ? " (its subs are the owner's: keep them)" : ""}`] : [];
  });
  const same = files.flatMap((f, i) => (!isService(f) && twins[base(f)] ? [[`${i + 1}.md`, twins[base(f)]]] : []));
  const ask = async () =>
    checkEntries(
      files,
      original,
      parse(
        await complete(
          `You adapt a website template's Markdown pages (services and blog posts) to one real local business. You get them as a JSON object of file name to file content. Return the same object: the same file names, each a whole Markdown file with the same frontmatter keys and value types (keep "order", "image", dates and slugs as they are), the title, description, lists and body rewritten. Each service page becomes a different one of this business's real services, so that together the pages cover the services listed for it; a blog post becomes a short, useful article for its customers. Where "Service pages" names a page's service, that page is about that service only.${withSubs ? `
A service page's "subs" list is its sub-services, shown in the site's menu and on the page. Where the owner gave them or the page already has them for its named service, keep the same items in the same order (translated into ${languageName(lang)} if they are in another language) and write the page about them; elsewhere write 4 to 8 short sub-services (2-4 words each) of that page's service, inside the business's field.` : ""}
${RULES(lang, b)}${rules && `\n\n${postPrompt(rules)}`}`,
          `${facts(b)}${assigned.length ? `\n\nService pages: ${assigned.join("; ")}.` : ""}\n\nFiles:\n${JSON.stringify(names)}${same.length ? `\n\nThe same posts in ${languageName(defaultLocale)}. Each file above becomes the translation of its post here: the same subject, facts and sections, in natural ${languageName(lang)}.\n${JSON.stringify(Object.fromEntries(same))}` : ""}`,
          { timeoutMs: 240_000 },
        ),
      ),
      twins,
    );
  // One retry: a wrong shape (keys, sub-service count) would put another service under this file name.
  const pages = await ask().catch(ask);
  files.forEach((f, i) => {
    let md = pages[i].replace(/\n*$/, "\n");
    // The AI cannot change the owner's list: in the default language it is put back as given, elsewhere when the count differs.
    const subs = twin(f) ? undefined : subsFor(b, pinned.get(f));
    if (subs && (lang === defaultLocale || readSubs(md).length !== subs.length)) md = writeSubs(md, subs);
    writeFileSync(f, md);
  });
};

const setDraft = (md: string) => (/^draft:\s*(true|false)\s*$/m.test(md) ? md.replace(/^draft:\s*(true|false)\s*$/m, "draft: false") : md);

/** Location pages: their own calls, at most 8 files each, so one bad answer doesn't take services or posts with it. */
export const rewriteLocationEntries = async (files: string[], lang: string, b: Business, geo?: GeoPages) => {
  if (!files.length) return;
  const original = Object.fromEntries(files.map((f) => [f, readFileSync(f, "utf8")]));
  const names = Object.fromEntries(files.map((f, i) => [`${i + 1}.md`, original[f]]));
  const level = geo ? areaLevel(geo.country, geo.areaType) : null;
  const parents = [...new Set(geo?.places.map((p) => p.parent ?? "") ?? [])];
  const inside = parents.length > 1 ? `, in several areas: each page's "parent" field says which one` : parents[0] ? `, all inside ${parents[0]}` : "";
  const area = geo
    ? `The site's service areas are ${level?.name ?? "places"} in ${countryName(geo.country)}${inside}.`
    : "The area type is the kind of place named in each page's \"place\" field.";
  const reply = parse(
    await complete(
      `You write the location pages of one real local business's website. You get them as a JSON object of file name to file content. Return the same object: the same file names, each a whole Markdown file with the same frontmatter keys and value types.
${area}
Each page must be unique for the place in its "place" field: why the business serves that place, real landmarks and specific directions, local organisations or jobs nearby, and FAQ questions that name the place. The title is the service plus the place in the page's language. Never copy another page and swap the name. Keep "areaType", "parent" and "country" as they are, and set "draft" to false.
${RULES(lang, b)}`,
      `${facts(b)}\n\nFiles:\n${JSON.stringify(names)}`,
      { timeoutMs: 240_000 },
    ),
  );
  files.forEach((f, i) => {
    const md = reply[`${i + 1}.md`];
    if (typeof md !== "string" || frontmatterKeys(md) !== frontmatterKeys(original[f])) throw new Error("the AI changed a page's frontmatter");
  });
  files.forEach((f, i) => writeFileSync(f, setDraft(reply[`${i + 1}.md`]).replace(/\n*$/, "\n")));
};

/**
 * Adapts the copied template in `dir` to the business, for each of `locales`. Returns what could not be
 * adapted (the template's text stays there); the reviews go in even without AI. Location pages are
 * rewritten in their own calls, in every locale folder the template kept.
 */
export const adaptToBusiness = async (
  dir: string,
  locales: string[],
  b: Business,
  geo?: GeoPages,
  onProgress?: (done: number, total: number) => void,
  // rebuild: a new site, whose service ids and menus follow the business (see servicemenu.ts); an existing site keeps its URLs.
  { defaultLocale = locales[0], rebuild = false, postRules }: { defaultLocale?: string; rebuild?: boolean; /** The writing rules for blog posts in a language (seo/skilltext.ts). */ postRules?: (lang: string) => string } = {},
): Promise<string[]> => {
  const content = join(dir, "src", "content");
  const locationRoot = join(content, "locations");
  const problems: string[] = [];
  const markdown = (lang: string) =>
    existsSync(content)
      ? readdirSync(content, { withFileTypes: true })
          .filter((d) => d.isDirectory() && existsSync(join(content, d.name, lang)))
          .flatMap((d) => readdirSync(join(content, d.name, lang)).filter((f) => f.endsWith(".md")).map((f) => join(content, d.name, lang, f)))
      : [];
  const isLocation = (file: string) => file.startsWith(locationRoot);
  const isPost = (file: string) => isPostFile(relative(dir, file).replaceAll("\\", "/"));
  // Progress counts AI calls: each locale's texts, entries and posts, then location pages in batches of 8.
  const ai = aiEnabled();
  let done = 0;
  const total = ai ? locales.reduce((n, lang) => n + (existsSync(join(content, "site", `${lang}.json`)) ? 3 : 2), 0) + locationLocales(dir).reduce((n, lang) => n + Math.ceil(markdown(lang).filter(isLocation).length / 8), 0) : 0;
  const step = () => onProgress?.(++done, total);
  onProgress?.(0, total);
  let release = () => {};
  const first = new Promise<void>((resolve) => (release = resolve));
  let postsReady = (_: boolean) => {};
  const firstPosts = new Promise<boolean>((resolve) => (postsReady = resolve));
  await Promise.all(
    locales.flatMap((lang) => {
      const site = join(content, "site", `${lang}.json`);
      if (!aiEnabled()) {
        if (existsSync(site)) writeFileSync(site, `${JSON.stringify(putReviews(JSON.parse(readFileSync(site, "utf8")), b), null, 2)}\n`);
        problems.push("AI is not configured, so the template's texts were kept");
        return [];
      }
      addServicePages(join(content, "services", lang), b.services);
      return [
        existsSync(site) ? rewriteSite(site, lang, b).catch((e) => {
          writeFileSync(site, `${JSON.stringify(putReviews(JSON.parse(readFileSync(site, "utf8")), b), null, 2)}\n`);
          problems.push(`texts (${lang}): ${e.message}`);
        }).finally(step) : null,
        // Other locales wait for the default one: they translate its service pages, file by file.
        (lang === defaultLocale || !locales.includes(defaultLocale) ? Promise.resolve() : first)
          .then(() => rewriteEntries(markdown(lang).filter((f) => !isLocation(f) && !isPost(f)), lang, b, defaultLocale, lang === defaultLocale ? {} : pagesIn(join(content, "services", defaultLocale))))
          .catch((e) => problems.push(`services (${lang}): ${e.message}`))
          .finally(() => (step(), lang === defaultLocale && release())),
        // Posts in their own call: they have writing rules, and one bad answer doesn't take the services with it.
        // Other locales translate the default one's posts (file by file), unless those failed.
        (lang === defaultLocale || !locales.includes(defaultLocale) ? Promise.resolve(false) : firstPosts)
          .then((ready) => rewriteEntries(markdown(lang).filter(isPost), lang, b, defaultLocale, ready ? pagesIn(join(content, "posts", defaultLocale)) : {}, postRules?.(lang)))
          .then(() => lang === defaultLocale && postsReady(true))
          .catch((e) => (problems.push(`blog posts (${lang}): ${e.message}`), lang === defaultLocale && postsReady(false)))
          .finally(step),
      ];
    }),
  );
  if (!aiEnabled()) {
    if (hasDraftLocations(dir)) problems.push("Location pages are drafts: write their text, then set draft to false");
  } else {
    // Before the location pages: they are written with the services' new links.
    if (rebuild) {
      try {
        renameServices(dir, defaultLocale);
        renamePosts(dir, defaultLocale);
        syncNavigation(dir, locales);
      } catch (e: any) {
        problems.push(`menus: ${e.message}`);
      }
    }
    await Promise.all(
      locationLocales(dir).map(async (lang) => {
        const files = markdown(lang).filter(isLocation);
        for (let i = 0; i < files.length; i += 8)
          await rewriteLocationEntries(files.slice(i, i + 8), lang, b, geo).catch((e) => problems.push(`location pages (${lang}): ${e.message}`)).finally(step);
      }),
    );
  }
  return [...new Set(problems)];
};
