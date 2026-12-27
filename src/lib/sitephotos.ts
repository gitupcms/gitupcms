/**
 * A new site's pictures: the owner's own photos and logo first, then stock photos that fit the business from Pixabay,
 * Pexels and Unsplash, in place of the template's. Runs on the copied template, after its texts are written.
 * Pixabay and Pexels photos are saved in the site (Pixabay forbids linking to its files); Unsplash's API terms ask for its own URLs, so those go in as links (content only).
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { aiEnabled, complete } from "./ai.ts";
import { frontmatterValue, slugify, writeValue } from "./servicemenu.ts";
import { facts, type Business } from "./sitecopy.ts";

const env = (name: string): string | undefined => process.env[name] || (import.meta as any).env?.[name] || undefined;
/** The stock photo services this server has a key for. */
export const stockSources = () => [...(env("PIXABAY_API_KEY") ? ["Pixabay"] : []), ...(env("PEXELS_API_KEY") ? ["Pexels"] : []), ...(env("UNSPLASH_ACCESS_KEY") ? ["Unsplash"] : [])];

export type Uploads = { logo?: Buffer; photos: Buffer[] };
export type Slot = { path: string; file: string; width: number; height: number; /** Where it shows, for the search words. */ used: string[]; /** Only named in src/content, so its path can become a URL. */ content: boolean; /** Belongs to one service or post. */ entry: boolean };
type Photo = { id: string; url: string; source: "Pixabay" | "Pexels" | "Unsplash"; name: string; link: string; /** What it shows: its tags or description. */ about: string; wide: boolean; ping?: string };

const ASSETS = "src/assets/site-images";
// Real people, clients' work and other companies' marks: a stock photo there would be a false claim.
const KEEP = /\/(doctors|cases|partners|users|team-members)\/|founder|avatar|logo|icon/i;
const TEXT = /\.(astro|tsx?|jsx?|json|mdx?|css)$/;

const walk = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)])) : [];

/** Services or posts that share a picture get a file each, the same one in every language. */
export const splitShared = (dir: string, locale: string) => {
  const content = join(dir, "src/content");
  const seen = new Set<string>();
  for (const collection of existsSync(content) ? readdirSync(content) : [])
    for (const file of walk(join(content, collection, locale)).filter((f) => /\.mdx?$/.test(f)).sort()) {
      const image = frontmatterValue(readFileSync(file, "utf8"), "image");
      if (!image || !existsSync(join(dir, ASSETS, image))) continue;
      if (!seen.has(image)) {
        seen.add(image);
        continue;
      }
      const name = file.split(/[\\/]/).pop()!;
      const own = `${image.slice(0, image.lastIndexOf("/"))}/${slugify(name.replace(/\.mdx?$/, ""))}-photo${image.slice(image.lastIndexOf("."))}`;
      copyFileSync(join(dir, ASSETS, image), join(dir, ASSETS, own));
      for (const lang of readdirSync(join(content, collection))) {
        const twin = join(content, collection, lang, name);
        if (existsSync(twin)) writeFileSync(twin, writeValue(readFileSync(twin, "utf8"), "image", own));
      }
      seen.add(own);
    }
};

/** The template's photos a new site replaces, the hero's first. */
export const photoSlots = async (dir: string, locale: string): Promise<Slot[]> => {
  const root = join(dir, ASSETS);
  const texts = walk(join(dir, "src")).filter((f) => TEXT.test(f)).map((f) => [f.slice(dir.length + 1).replaceAll("\\", "/"), readFileSync(f, "utf8")] as const);
  const slots: Slot[] = [];
  for (const file of walk(root).filter((f) => /\.(webp|jpe?g|png|avif)$/i.test(f)).sort()) {
    const path = file.slice(root.length).replaceAll("\\", "/");
    if (KEEP.test(path)) continue;
    const at = texts.filter(([, text]) => text.includes(path));
    if (!at.length) continue;
    const used = at.flatMap(([f, text]) => {
      if (/\.mdx?$/.test(f)) return f.includes(`/${locale}/`) ? [frontmatterValue(text, "title") ?? ""] : [];
      if (!f.endsWith(`site/${locale}.json`)) return [];
      const i = text.indexOf(path);
      return [text.slice(Math.max(0, i - 250), i + 150).replace(/[\s{}[\]"]+/g, " ")];
    });
    const { width = 1200, height = 800 } = await sharp(file).metadata();
    slots.push({ path, file, width, height, used: used.filter(Boolean).slice(0, 3), content: at.every(([f]) => f.startsWith("src/content/")), entry: at.every(([f]) => /\.mdx?$/.test(f)) });
  }
  // The home page's own hero picture, whatever its file is called.
  const home = texts.find(([f]) => f.endsWith(`content/site/${locale}.json`))?.[1];
  const page = home ? JSON.parse(home) : {};
  const hero = JSON.stringify(page.hero ?? page.home?.hero ?? "");
  const rank = (s: Slot) => (hero.includes(s.path) ? 0 : /hero/.test(s.path) ? 1 : s.entry ? 3 : 2);
  return slots.sort((a, b) => rank(a) - rank(b));
};

const shape = (s: Slot) => (s.width > s.height * 1.15 ? "landscape" : s.height > s.width * 1.15 ? "portrait" : "square");
const json = (reply: string) => JSON.parse(reply.replace(/^```\w*\n?|```$/g, "").trim());
const whole = (b: Business, slots: Slot[]) => `${facts(b)}\n\nPictures (path, shape: where it is used):\n${slots.map((s) => `${s.path}, ${shape(s)}: ${s.used.join(" | ") || "a general picture of the page"}`).join("\n")}`;

/** The site's searches, the most general first: from the AI in English, else the field and the page titles. */
const searches = async (slots: Slot[], b: Business): Promise<string[]> => {
  const plain = [b.category || b.name, ...slots.filter((s) => s.entry).map((s) => s.used[0] ?? "")];
  const asked = aiEnabled()
    ? await complete(
        `You plan the stock photo searches for a local business's website. Return only a JSON array of 10 to 14 different searches in ENGLISH, each 1 to 3 plain words that many photos are tagged with ("carpet cleaning", "vacuum cleaner", "sofa"). The first 2 are the most general ones for the business's trade; then its services, tools, materials, workplace, the clean or finished result, and people doing this work. Words must not have another common meaning (not "stain", "dust mite" or "fan"). No abstract words, no vehicles (they carry other companies' names), no brands, no places.`,
        whole(b, slots),
        { timeoutMs: 90_000, effort: "low" },
      ).then(json).catch(() => null)
    : null;
  const list = (Array.isArray(asked) && asked.length ? asked : plain).filter((x: unknown): x is string => typeof x === "string").map((x) => x.trim().slice(0, 80)).filter(Boolean);
  return [...new Set(list)].slice(0, 14);
};

/** Which found photo goes where, by what the photos show; the AI leaves out a picture nothing fits. */
const choose = async (slots: Slot[], b: Business, pool: Photo[]): Promise<Record<string, string>> => {
  if (!aiEnabled()) return {};
  const out = await complete(
    `You place stock photos on a local business's website. You get its pictures and a list of photos (id, shape: what it shows). Return only a JSON object of picture path to photo id.
Choose only by what a customer would see: the photo must plainly belong to this trade and to that place on the page. The home page's hero comes first and gets the clearest photo of the work or its result. Prefer landscape photos for landscape pictures. Use each photo once.
Never choose a photo that could look odd, sad, dirty, medical or frightening there, one that shows another company, or one about something else that only shares a word. Leave a path out when nothing fits.`,
    `${whole(b, slots)}\n\nPhotos:\n${pool.map((p) => `${p.id}, ${p.wide ? "landscape" : "portrait"}: ${p.about.slice(0, 110)}`).join("\n")}`,
    { timeoutMs: 150_000 }, // Full thinking: with less it put a parcel company's van on a carpet cleaner's page.
  ).then(json).catch(() => null);
  return out && typeof out === "object" ? out : {};
};

const get = async (url: string, headers: Record<string, string> = {}) => {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return res;
};

// Pixabay asks for the same search to be cached for 24 hours; its image addresses last as long.
// shortcut: in memory, so a restart forgets it; use a table if searches come near its 100 a minute.
const DAY = 24 * 60 * 60_000;
const cached = new Map<string, { at: number; photos: Photo[] }>();
const searchPixabay = async (words: string): Promise<Photo[]> => {
  const q = new URLSearchParams({ q: words.slice(0, 100), image_type: "photo", safesearch: "true", per_page: "30" });
  const key = String(q);
  const known = cached.get(key);
  if (known && Date.now() - known.at < DAY) return known.photos;
  q.set("key", env("PIXABAY_API_KEY")!);
  const { hits = [] } = await (await get(`https://pixabay.com/api/?${q}`)).json();
  const photos = hits.map((p: any): Photo => ({ id: `x${p.id}`, url: String(p.largeImageURL), source: "Pixabay", name: String(p.user), link: String(p.pageURL), about: String(p.tags ?? ""), wide: p.imageWidth > p.imageHeight }));
  if (cached.size >= 500) cached.delete(cached.keys().next().value!);
  cached.set(key, { at: Date.now(), photos });
  return photos;
};
const searchPexels = async (words: string): Promise<Photo[]> => {
  const q = new URLSearchParams({ query: words, per_page: "30" });
  const { photos = [] } = await (await get(`https://api.pexels.com/v1/search?${q}`, { Authorization: env("PEXELS_API_KEY")! })).json();
  return photos.map((p: any) => ({ id: `p${p.id}`, url: String(p.src?.large2x || p.src?.original), source: "Pexels", name: String(p.photographer), link: String(p.url), about: String(p.alt ?? ""), wide: p.width > p.height }));
};
const UTM = "utm_source=gitupcms&utm_medium=referral";
const searchUnsplash = async (words: string): Promise<Photo[]> => {
  const q = new URLSearchParams({ query: words, per_page: "30", content_filter: "high" });
  const { results = [] } = await (await get(`https://api.unsplash.com/search/photos?${q}`, { Authorization: `Client-ID ${env("UNSPLASH_ACCESS_KEY")}` })).json();
  return results.map((p: any) => ({ id: `u${p.id}`, url: String(p.urls?.raw), source: "Unsplash", name: String(p.user?.name), link: `${p.user?.links?.html}?${UTM}`, ping: String(p.links?.download_location), about: String(p.alt_description ?? ""), wide: p.width > p.height }));
};

/** The photo cut to the slot's size, in the slot's own format, so the layout stays as it was. */
const fit = (bytes: Buffer, s: Pick<Slot, "width" | "height" | "path">) => {
  const img = sharp(bytes).rotate().resize(s.width, s.height, { fit: "cover", position: "attention" });
  return (/\.png$/i.test(s.path) ? img.png({ palette: true }) : /\.jpe?g$/i.test(s.path) ? img.jpeg({ quality: 80 }) : /\.avif$/i.test(s.path) ? img.avif({ quality: 55 }) : img.webp({ quality: 78 })).toBuffer();
};
const SOURCES: Record<Photo["source"], { search: (words: string) => Promise<Photo[]>; hosts: string[] }> = {
  Pixabay: { search: searchPixabay, hosts: ["https://pixabay.com/get/", "https://cdn.pixabay.com/"] },
  Pexels: { search: searchPexels, hosts: ["https://images.pexels.com/"] },
  Unsplash: { search: searchUnsplash, hosts: ["https://images.unsplash.com/"] },
};

/** Photos for every search, up to 14 of each; the next service only when one has few. */
const findPhotos = async (words: string[], sources: string[], problem: (text: string) => void) => {
  const lists = await Promise.all(
    words.map(async (w) => {
      const found: Photo[] = [];
      for (const source of (Object.keys(SOURCES) as Photo["source"][]).filter((x) => sources.includes(x)))
        try {
          if (found.length < 5) found.push(...(await SOURCES[source].search(w)).filter((p) => SOURCES[source].hosts.some((h) => p.url.startsWith(h))));
        } catch (e: any) {
          problem(`photos: ${e.message}`);
        }
      return found;
    }),
  );
  const taken = new Set<string>();
  return lists.flatMap((list) => list.filter((p) => !taken.has(p.id) && taken.add(p.id)).slice(0, 14));
};

/** Puts the pictures in; returns what could not be done. */
export const putPhotos = async (dir: string, locale: string, b: Business, uploads: Uploads, onDone?: (done: number, total: number) => void): Promise<string[]> => {
  const problems = new Set<string>();
  const settings = join(dir, "src/content/settings/site.json");
  if (existsSync(settings)) {
    // Empty shows the business's name: the template's logo is not its logo.
    const site = JSON.parse(readFileSync(settings, "utf8"));
    site.logo = "";
    if (uploads.logo)
      try {
        const png = await sharp(uploads.logo, { density: 200 }).rotate().trim().resize(640, 240, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
        mkdirSync(join(dir, "public/brand"), { recursive: true });
        writeFileSync(join(dir, "public/brand/logo.png"), png);
        site.logo = "/brand/logo.png";
      } catch {
        problems.add("logo: the file is not a picture that can be read");
      }
    writeFileSync(settings, `${JSON.stringify(site, null, 2)}\n`);
  }
  const sources = stockSources();
  if (!uploads.photos.length && !sources.length) return [...problems];
  splitShared(dir, locale);
  const all = await photoSlots(dir, locale);
  // A phone and a desktop version of one picture stay one picture.
  const pair = (s: Slot) => all.find((x) => x !== s && x.path === s.path.replace("-mobile.", "-desktop."));
  const slots = all.filter((s) => !(s.path.includes("-mobile.") && pair(s)));
  const save = async (s: Slot, bytes: Buffer) => {
    for (const x of [s, ...all.filter((x) => pair(x) === s && x.path.includes("-mobile."))]) writeFileSync(x.file, await fit(bytes, x));
  };
  // The owner's photos: the hero and the page sections first; a service's picture is never a guess. The rest wait in the media folder.
  const filled = new Set<Slot>();
  const general = slots.filter((s) => !s.entry);
  for (const [i, bytes] of uploads.photos.entries())
    try {
      const slot = general[filled.size];
      if (slot) await save(slot, bytes), filled.add(slot);
      const kept = join(dir, ASSETS, "uploads", `photo-${i + 1}.webp`);
      mkdirSync(dirname(kept), { recursive: true });
      if (!slot) writeFileSync(kept, await sharp(bytes).rotate().resize(2000, 2000, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer());
    } catch {
      problems.add(`photo ${i + 1}: the file is not a picture that can be read`);
    }
  const open = slots.filter((s) => !filled.has(s));
  const credits = new Map<string, { source: string; name: string; url: string }>();
  if (sources.length && open.length) {
    const pool = await findPhotos(await searches(open, b), sources, (text) => problems.add(text));
    const chosen = pool.length ? await choose(open, b, pool) : {};
    const byId = new Map(pool.map((p) => [p.id, p]));
    const fits = (p: Photo | undefined, s: Slot): p is Photo => Boolean(p && !taken.has(p.id) && (p.source !== "Unsplash" || s.content));
    const taken = new Set<string>();
    const picks = new Map<Slot, Photo>();
    const take = (s: Slot, p: Photo) => (taken.add(p.id), picks.set(s, p));
    for (const s of open) {
      const p = byId.get(chosen[s.path]);
      if (fits(p, s)) take(s, p);
    }
    // Nothing fitted: an unused photo of the general searches (the pool starts with them), in the picture's own shape.
    for (const s of open.filter((s) => !picks.has(s))) {
      const p = pool.find((p) => fits(p, s) && p.wide === (shape(s) !== "portrait")) ?? pool.find((p) => fits(p, s));
      if (p) take(s, p);
    }
    let done = 0;
    const fill = async (s: Slot) => {
      const photo = picks.get(s);
      if (photo)
        try {
          const { source } = photo;
          if (source !== "Unsplash") await save(s, Buffer.from(await (await get(photo.url)).arrayBuffer()));
          else {
            const files = [s, ...all.filter((x) => pair(x) === s && x.path.includes("-mobile."))];
            for (const f of walk(join(dir, "src/content"))) {
              const text = readFileSync(f, "utf8");
              const next = files.reduce((t, x) => t.replaceAll(`"${x.path}"`, `"${photo.url}"`).replaceAll(`: ${x.path}\n`, `: "${photo.url}"\n`), text);
              if (next !== text) writeFileSync(f, next);
            }
            files.forEach((x) => rmSync(x.file, { force: true }));
            // Unsplash counts a use this way (its API terms); the site is fine without it.
            if (photo.ping?.startsWith("https://api.unsplash.com/")) void get(photo.ping, { Authorization: `Client-ID ${env("UNSPLASH_ACCESS_KEY")}` }).catch(() => {});
          }
          credits.set(`${source}${photo.name}`, { source, name: photo.name, url: photo.link });
        } catch (e: any) {
          problems.add(`photos: ${e.message}`);
        }
      onDone?.(++done, open.length);
    };
    const queue = [...open];
    await Promise.all(Array.from({ length: 5 }, async () => { for (let s = queue.shift(); s; s = queue.shift()) await fill(s); }));
  }
  if (credits.size) {
    mkdirSync(join(dir, "src/data"), { recursive: true });
    writeFileSync(join(dir, "src/data/photo-credits.json"), `${JSON.stringify([...credits.values()], null, 2)}\n`);
  }
  // The share picture shows the template's business too: the hero instead.
  const share = join(dir, "public/og-image.png");
  const hero = slots.find((s) => existsSync(s.file));
  if (hero && existsSync(share) && (filled.has(hero) || credits.size)) writeFileSync(share, await fit(readFileSync(hero.file), { width: 1200, height: 630, path: "og.png" }));
  return [...problems];
};
