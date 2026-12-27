import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import sharp from "sharp";
import { photoSlots, putPhotos, splitShared } from "./sitephotos.ts";
import type { Business } from "./sitecopy.ts";

const realFetch = globalThis.fetch;
const dirs: string[] = [];
after(() => {
  globalThis.fetch = realFetch;
  delete process.env.PIXABAY_API_KEY;
  delete process.env.PEXELS_API_KEY;
  delete process.env.UNSPLASH_ACCESS_KEY;
  dirs.forEach((d) => rmSync(d, { recursive: true, force: true }));
});
const copy = () => {
  const dir = mkdtempSync(join(tmpdir(), "gitupcms-photos-"));
  dirs.push(dir);
  for (const part of ["src", "public"]) cpSync(`apps/repair-services-starter/${part}`, join(dir, part), { recursive: true });
  return dir;
};
const business: Business = { name: "Vale Hali", category: "Halı yıkama", address: "", rating: "", reviews: "", userReviews: [], manual: true };
const colour = (background: string, width = 1600, height = 1000) => sharp({ create: { width, height, channels: 3, background } }).jpeg().toBuffer();
const settings = (dir: string) => JSON.parse(readFileSync(join(dir, "src/content/settings/site.json"), "utf8"));
const average = async (file: string) => (await sharp(file).stats()).channels.slice(0, 3).map((c) => Math.round(c.mean));

test("without keys and uploads the pictures stay, but the template's logo goes", async () => {
  delete process.env.PEXELS_API_KEY;
  delete process.env.UNSPLASH_ACCESS_KEY;
  const dir = copy();
  const hero = readFileSync(join(dir, "src/assets/site-images/repair/hero-desktop.webp"));
  assert.deepEqual(await putPhotos(dir, "tr", business, { photos: [] }), []);
  assert.equal(settings(dir).logo, "");
  assert.deepEqual(readFileSync(join(dir, "src/assets/site-images/repair/hero-desktop.webp")), hero);
});

test("the owner's logo and photos: the hero first, in the size the layout had; an unreadable file is only noted", async () => {
  const dir = copy();
  const file = join(dir, "src/assets/site-images/repair/hero-desktop.webp");
  const before = await sharp(file).metadata();
  const notes = await putPhotos(dir, "tr", business, { logo: await colour("#00ff00", 900, 300), photos: [Buffer.from("no picture"), await colour("#ff0000")] });
  assert.equal(notes.length, 1);
  assert.equal(settings(dir).logo, "/brand/logo.png");
  assert.ok(existsSync(join(dir, "public/brand/logo.png")));
  const after = await sharp(file).metadata();
  assert.deepEqual([after.width, after.height], [before.width, before.height]);
  for (const f of [file, file.replace("desktop", "mobile")]) assert.ok((await average(f))[0] > 200);
});

test("stock photos: every slot a different one, Unsplash as links in the content, Pexels as files, with credits", async () => {
  process.env.PEXELS_API_KEY = "test-pexels";
  process.env.UNSPLASH_ACCESS_KEY = "test-unsplash";
  const jpg = await colour("#0000ff");
  const pinged: string[] = [];
  const list = Array.from({ length: 40 }, (_, i) => i);
  globalThis.fetch = (async (input: any, init: any) => {
    const url = String(input);
    if (url.startsWith("https://api.pexels.com/v1/search")) {
      assert.equal(init.headers.Authorization, "test-pexels");
      // Nothing for every other search: Unsplash is asked next.
      if (new URL(url).searchParams.get("query") !== business.category) return Response.json({ photos: [] });
      return Response.json({ photos: [{ id: "x", src: { large2x: "http://127.0.0.1/secret" } }, ...list.map((i) => ({ id: i, photographer: `P${i}`, url: `https://www.pexels.com/photo/${i}`, src: { large2x: `https://images.pexels.com/photos/${i}.jpeg` } }))] });
    }
    if (url.startsWith("https://api.unsplash.com/search")) return Response.json({ results: list.map((i) => ({ id: i, urls: { raw: `https://images.unsplash.com/photo-${i}?ixid=a&ixlib=b` }, user: { name: `U${i}`, links: { html: `https://unsplash.com/@u${i}` } }, links: { download_location: `https://api.unsplash.com/photos/${i}/download` } })) });
    if (url.startsWith("https://images.pexels.com/")) return new Response(new Uint8Array(jpg));
    if (url.startsWith("https://api.unsplash.com/photos/")) return pinged.push(url), Response.json({});
    throw new Error(`unexpected ${url}`);
  }) as typeof fetch;
  const dir = copy();
  assert.deepEqual(await putPhotos(dir, "tr", business, { photos: [] }), []);
  const site = readFileSync(join(dir, "src/content/site/tr.json"), "utf8");
  JSON.parse(site);
  const all = [site, ...["plumbing", "drains", "heating", "roofing"].map((n) => readFileSync(join(dir, `src/content/services/tr/${n}.md`), "utf8"))].join("\n");
  const links = all.match(/https:\/\/images\.unsplash\.com\/photo-\d+/g) ?? [];
  assert.ok(links.length > 0);
  assert.equal(pinged.length, new Set(pinged).size);
  assert.ok((await average(join(dir, "src/assets/site-images/repair/hero-desktop.webp")))[2] > 200);
  // No page points at a picture that is gone.
  for (const [path] of all.matchAll(/\/repair\/[\w-]+\.webp/g)) assert.ok(existsSync(join(dir, "src/assets/site-images", path)), path);
  const credits = JSON.parse(readFileSync(join(dir, "src/data/photo-credits.json"), "utf8"));
  assert.deepEqual([...new Set(credits.map((c: any) => c.source))].sort(), ["Pexels", "Unsplash"]);
});

test("Pixabay comes first: saved as files, a repeated search is not sent again, the key is in no file", async () => {
  process.env.PIXABAY_API_KEY = "test-pixabay";
  process.env.PEXELS_API_KEY = "test-pexels";
  delete process.env.UNSPLASH_ACCESS_KEY;
  const jpg = await colour("#00ff00", 1280, 850);
  const asked: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    if (url.origin === "https://pixabay.com" && url.pathname === "/api/") {
      asked.push(url.search);
      assert.equal(url.searchParams.get("key"), "test-pixabay");
      assert.equal(url.searchParams.get("safesearch"), "true");
      return Response.json({ hits: Array.from({ length: 60 }, (_, i) => ({ id: `${asked.length}-${i}`, user: `X${i}`, tags: "carpet", imageWidth: 3, imageHeight: 2, pageURL: `https://pixabay.com/photos/${i}/`, largeImageURL: `https://pixabay.com/get/${i}_1280.jpg` })) });
    }
    if (url.href.startsWith("https://pixabay.com/get/")) return new Response(new Uint8Array(jpg));
    throw new Error(`unexpected ${url.hostname}`);
  }) as typeof fetch;
  const dir = copy();
  assert.deepEqual(await putPhotos(dir, "tr", business, { photos: [] }), []);
  const first = asked.length;
  assert.ok(first > 0);
  assert.ok((await average(join(dir, "src/assets/site-images/repair/hero-desktop.webp")))[1] > 200);
  const credits = readFileSync(join(dir, "src/data/photo-credits.json"), "utf8");
  assert.match(credits, /https:\/\/pixabay\.com\/photos\//);
  assert.ok(!credits.includes("test-pixabay"));
  assert.ok(!readFileSync(join(dir, "src/content/site/tr.json"), "utf8").includes("pixabay.com"));
  await putPhotos(copy(), "tr", business, { photos: [] });
  assert.equal(asked.length, first);
  delete process.env.PIXABAY_API_KEY;
});

test("the AI looks at the photos: one it leaves out is on no page, even when there are too few or one does not load", async () => {
  process.env.PIXABAY_API_KEY = "test-pixabay";
  delete process.env.PEXELS_API_KEY;
  delete process.env.UNSPLASH_ACCESS_KEY;
  const before = process.env.AI_BASE_URL;
  process.env.AI_BASE_URL = "http://ai.test/v1";
  const jpg = await colour("#00ff00", 1280, 850);
  const got = new Set<string>();
  let looked = 0;
  globalThis.fetch = (async (input: any, init: any) => {
    const url = new URL(String(input));
    if (url.hostname === "ai.test") {
      const [system, user] = JSON.parse(init.body).messages.map((m: any) => m.content);
      const content = system.startsWith("You plan") ? '["sofa cleaning test"]' : Array.isArray(user) ? (looked++ ? '{"1": [3, "a clean sofa"], "2": [2, "a carpet"]}' : '{"2": [3, "a clean sofa"] "3": [2, "a carpet"], "4": [2, "a fence"], "99": [3, "none"]}') : "{}";
      return Response.json({ choices: [{ message: { content } }] });
    }
    if (url.pathname === "/api/") return Response.json({ hits: Array.from({ length: 9 }, (_, i) => ({ id: i + 1, user: `X${i + 1}`, tags: "carpet", imageWidth: 3, imageHeight: 2, pageURL: `https://pixabay.com/photos/${i + 1}/`, previewURL: `https://cdn.pixabay.com/photo/${i + 1}_150.jpg`, largeImageURL: `https://pixabay.com/get/${i + 1}_1280.jpg` })) });
    if (url.href.endsWith("_1280.jpg")) got.add(url.pathname);
    if (url.pathname === "/get/3_1280.jpg") return new Response("gone", { status: 404 });
    return new Response(new Uint8Array(jpg));
  }) as typeof fetch;
  try {
    const dir = copy();
    await putPhotos(dir, "tr", business, { photos: [] });
    assert.equal(looked, 2);
    assert.deepEqual([...got].sort(), ["/get/2_1280.jpg", "/get/3_1280.jpg"]);
    for (const s of await photoSlots(dir, "tr")) assert.ok((await average(s.file))[1] > 200, s.path);
  } finally {
    if (before === undefined) delete process.env.AI_BASE_URL;
    else process.env.AI_BASE_URL = before;
    delete process.env.PIXABAY_API_KEY;
  }
});

test("a service that refuses leaves the template's pictures and says so once", async () => {
  process.env.PEXELS_API_KEY = "wrong";
  delete process.env.UNSPLASH_ACCESS_KEY;
  globalThis.fetch = (async () => new Response("no", { status: 401 })) as typeof fetch;
  const dir = copy();
  assert.deepEqual(await putPhotos(dir, "tr", business, { photos: [] }), ["photos: api.pexels.com answered 401"]);
  assert.equal(existsSync(join(dir, "src/data/photo-credits.json")), false);
});

test("services sharing a picture get one each, the same in every language", async () => {
  const dir = copy();
  for (const lang of ["en", "tr"]) {
    const file = join(dir, `src/content/services/${lang}/roofing.md`);
    writeFileSync(file, readFileSync(file, "utf8").replace(/^image:.*$/m, 'image: "/repair/service-drains.webp"'));
  }
  splitShared(dir, "tr");
  for (const lang of ["en", "tr"]) assert.match(readFileSync(join(dir, `src/content/services/${lang}/roofing.md`), "utf8"), /image: "\/repair\/roofing-photo\.webp"/);
  assert.ok((await photoSlots(dir, "tr")).some((s) => s.path === "/repair/roofing-photo.webp" && s.entry));
});
