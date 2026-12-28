/**
 * Gitupcms Marketing: { action, ... }. The site check reads the live site (or its local dev copy); the AI turns a request
 * ("fix all missing descriptions") into proposed changes; approving one commits it to the repo, and undo writes the
 * old value back if nobody changed it since. After a fix the check's findings are updated at once (the live site
 * shows the fix after its next deploy).
 */
import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { aiEnabled, complete } from "@/lib/ai";
import { astroConfigObject, quote, readAstroConfig, setProperty } from "@/lib/configedit";
import { devPreview, devPreviewEnabled, syncDevPreview } from "@/lib/devserver";
import { commitFiles, HttpError, readBlobs, type Change } from "@/lib/github";
import { PAGE_SETTINGS } from "@/lib/pagesettings";
import { pluginEnabled } from "@/lib/plugins";
import { checkRedirects, editRedirects, readRedirects } from "@/lib/redirects";
import { commitForReview, reviewMode } from "@/lib/review";
import { loadSite, requireAdmin, requireEditor, type Site } from "@/lib/site";
import { sitePaths } from "@/lib/manage";
import { previewUrl } from "@/lib/visual";
import { assertPublicUrl } from "@/lib/publicurl";
import { crawl } from "@/lib/seo/crawl";
import { findingsOf } from "@/lib/seo/checks";
import { readAlt, showsImage, writeAlt } from "@/lib/seo/alt";
import { addSitemap, hasSitemap, removeSitemap, SITEMAP_FILE, SITEMAP_SOURCE } from "@/lib/seo/sitemap";
import { defaultSkill, fullSkillText, siteSkills, skillText } from "@/lib/seo/skilltext";
import { SKILLS } from "@/lib/seo/skillfiles";
import { isOwnSkill, namedSkills, OWN_SKILLS, parseSkill, SEO_SKILLS, skillFile, skillPath } from "@/lib/seo/skills";
import * as store from "@/lib/seo/store";
import { cacheKey, HOUR, makeCache, maskKey, parsePageSpeed, type PsResult } from "@/lib/seo/pagespeed";
import { astroBase, BOTS, blocked, defaultRobots, findTarget, readField, routePath, setBots, writeField, type Field } from "@/lib/seo/targets";

const ROBOTS = "public/robots.txt";
const LLMS = "public/llms.txt";
const PAGE_FIELDS = new Set(["title", "description", "ogImage", "schema"]);
const KINDS = new Set<store.Kind>(["title", "description", "ogImage", "schema", "alt", "robots", "llms", "sitemap", "redirect", "keyword", "skill"]);
const str = (v: unknown, max: number) => String(v ?? "").slice(0, max);

/** The site the check reads: the live site, else the local `astro dev` copy once it is running. */
const siteBase = async (site: Site) => {
  const live = await previewUrl(site);
  if (live) {
    await assertPublicUrl(live, site.t);
    return { url: live, dev: false };
  }
  if (!devPreviewEnabled()) throw new HttpError("Set the site's address (Settings → Preview URL) so Gitupcms Marketing can read it.", 409);
  const dev = devPreview(site);
  if ("url" in dev) return { url: dev.url, dev: true };
  if ("error" in dev) throw new HttpError(`The site's preview didn't start: ${dev.error.slice(-300)}`, 502);
  return { starting: site.t(dev.step) };
};

const text = async (site: Site, path: string) => {
  const entry = site.tree.entries.find((e) => e.type === "blob" && e.path === path);
  return entry ? ((await readBlobs(site.octokit, site.owner, site.repo, [entry])).get(path) ?? "") : null;
};
const paths = (site: Site) => site.tree.entries.filter((e) => e.type === "blob").map((e) => e.path);

/** What the changes need from astro.config: languages, base path, address. */
const contextOf = async (site: Site) => {
  const configPath = site.tree.entries.find((e) => /^astro\.config\.(m?[jt]s|cjs)$/.test(e.path))?.path ?? null;
  const src = configPath ? ((await text(site, configPath)) ?? "") : "";
  const config = readAstroConfig(src);
  const live = await previewUrl(site);
  // A local or placeholder address isn't public: site files then get paths.
  const pub = (u: string | null | undefined) => (u && !/example\.(com|org)|localhost|127\.0\.0\.1/.test(u) ? new URL(u).origin : null);
  const origin = pub(live) ?? pub(config.site);
  return { configPath, i18n: config.i18n, base: astroBase(src), origin, sitemap: hasSitemap(src) };
};
type Ctx = Awaited<ReturnType<typeof contextOf>>;

/** One file a change writes: its value in the file's text, and the text with a new value ("" clears it). */
type Part = { path: string; read: (t: string) => string; write: (t: string, v: string) => string | null };
const needConfig = (ctx: Ctx) => {
  if (!ctx.configPath) throw new HttpError("This site has no astro.config.", 409);
  return ctx.configPath;
};
const plan = async (site: Site, c: Pick<store.Change, "kind" | "url" | "target">, ctx: Ctx): Promise<Part[]> => {
  switch (c.kind) {
    case "keyword":
      return [];
    // Whole files: an empty value deletes them.
    case "robots":
    case "llms":
      return [{ path: c.kind === "robots" ? ROBOTS : LLMS, read: (t) => t, write: (_, v) => (v.trim() ? `${v.trim()}\n` : null) }];
    case "skill": {
      const id = c.target;
      if (!isOwnSkill(id)) throw new HttpError("Unknown skill.", 400);
      return [{ path: skillPath(id), read: (t) => (t ? parseSkill(id, t).body : ""), write: (_, v) => (v.trim() ? skillFile(SKILLS[id], v) : null) }];
    }
    case "sitemap": {
      const withSite = (t: string) => {
        if (readAstroConfig(t).site) return t;
        if (!ctx.origin) throw new HttpError("A sitemap needs the site's address: set it in Settings → Preview URL (or `site` in astro.config).", 409);
        return setProperty(t, astroConfigObject(t), "site", quote(t, ctx.origin));
      };
      return [
        { path: needConfig(ctx), read: (t) => (hasSitemap(t) ? "on" : ""), write: (t, v) => (v ? withSite(addSitemap(t)) : removeSitemap(t)) },
        { path: SITEMAP_FILE, read: (t) => (t ? "on" : ""), write: (_, v) => (v ? SITEMAP_SOURCE : null) },
      ];
    }
    case "redirect": {
      const from = routePath(c.target ?? "", ctx.base);
      return [
        {
          path: needConfig(ctx),
          read: (t) => readRedirects(t).redirects.find((r) => r.from === from)?.to ?? "",
          write: (t, v) => {
            const { redirects, editable } = readRedirects(t);
            if (!editable) throw new HttpError("astro.config's redirects aren't a plain list, so they're edited in the code.", 422);
            const list = redirects.filter((r) => r.from !== from);
            if (v) list.push({ from, to: v, status: 301 });
            return editRedirects(t, checkRedirects(list));
          },
        },
      ];
    }
    case "alt": {
      // Every .astro / Markdown file under src/ that shows the image by its address.
      const entries = site.tree.entries.filter((e) => e.type === "blob" && /^src\/.*\.(astro|mdx?)$/.test(e.path) && (e.size ?? 0) <= 256 * 1024);
      const texts = await readBlobs(site.octokit, site.owner, site.repo, entries);
      const src = c.target ?? "";
      const name = decodeURI(new URL(src, "http://x").pathname.split("/").pop() ?? "");
      const found = entries.filter((e) => (texts.get(e.path) ?? "").includes(name) && showsImage(e.path, texts.get(e.path) ?? "", src)).map((e) => e.path);
      if (!found.length) throw new HttpError(`${name}: its tag wasn't found in the source (it may come from an import or a variable). Add its alt text in the code, e.g. with the AI Editor.`, 422);
      return found.map((path) => ({ path, read: (t) => readAlt(path, t, src) ?? "", write: (t, v) => writeAlt(path, t, src, v || null) }));
    }
  }
  const field = c.kind as Field;
  const t = findTarget(paths(site), site.schema.collections, routePath(c.url ?? "/", ctx.base), field, ctx.i18n, await sitePaths(site));
  if ("error" in t) throw new HttpError(t.error, 422);
  const check = (v: string) => {
    if (field !== "schema" || !v.trim()) return v;
    try {
      return JSON.stringify(JSON.parse(v), null, 2);
    } catch {
      throw new HttpError("The structured data isn't valid JSON.", 400);
    }
  };
  if (t.kind === "settings") {
    if (!site.sha(PAGE_SETTINGS)) throw new HttpError("Page settings aren't set up for this site yet: open Pages → Page settings to add them.", 409);
    return [{ path: PAGE_SETTINGS, read: (x) => readField(t, field, x), write: (x, v) => writeField(t, field, x, check(v)) }];
  }
  const format = site.schema.collections.find((col) => col.name === t.collection)?.format;
  return [{ path: t.path, read: (x) => readField(t, field, x, format), write: (x, v) => writeField(t, field, x, v, format) }];
};

/** One commit for several changes. Returns the review PR in review mode. */
const commit = async (site: Site, message: string, texts: Map<string, string | null>) => {
  const changes: Change[] = [...texts].map(([path, t]) => (t === null ? { path, delete: true as const } : { path, content: Buffer.from(t, "utf8").toString("base64") }));
  if (!changes.length) return {};
  const repo = { owner: site.owner, repo: site.repo, author: site.author, message, changes };
  if (reviewMode(site)) return { review: await commitForReview(site, "seo", message, (branch) => commitFiles(site.octokit, { ...repo, branch })) };
  await commitFiles(site.octokit, { ...repo, branch: site.branch });
  void syncDevPreview(site, true);
  return {};
};

/** The check's findings with the fixes in, so issues go away now rather than after the next deploy and check. */
const patchRun = (site: Site, done: { c: store.Change; value: string }[], undo = false) => {
  const run = store.lastRun(site.owner, site.repo);
  if (!run) return;
  for (const { c, value } of done) {
    const page = run.facts.find((p) => p.url === c.url);
    const mark = (p: { pending?: string[] }) => (p.pending = [...new Set([...(p.pending ?? []), c.kind])]);
    // Undone page fields go back to the template's default, which only the next check can see.
    if (page && !undo && (c.kind === "title" || c.kind === "description" || c.kind === "ogImage")) page[c.kind] = value;
    if (page && !undo && c.kind === "schema") page.jsonLd = value.trim() ? [{ ok: true, types: [JSON.parse(value)["@type"] ?? []].flat().map(String) }] : [];
    if (page && !undo && c.kind !== "keyword") mark(page);
    if (c.kind === "alt") for (const p of run.facts) for (const i of p.images) if (i.src === c.target) (i.alt = value || null), mark(p);
    if (c.kind === "robots" || c.kind === "llms") run.files[c.kind] = !!value.trim();
    if (c.kind === "sitemap") run.files.sitemap = !!value;
    if (c.kind === "redirect" && c.target && value) delete run.links[c.target];
  }
  store.saveRun(site.owner, site.repo, { ...run, ...findingsOf({ ...run, keywords: store.keywords(site.owner, site.repo) }) }, false);
};

/** Applies proposals (with `edits` replacing their values): the ones that can be written go in one commit. */
const apply = async (site: Site, ids: number[], edits: Record<string, unknown> = {}) => {
  const ctx = await contextOf(site);
  const texts = new Map<string, string | null>();
  // `before` is the file's own value (empty: the template's default), which undo writes back.
  const done: { c: store.Change; before: string; value: string }[] = [];
  const failed: { id: number; error: string }[] = [];
  for (const id of ids) {
    const c = store.change(site.owner, site.repo, id);
    if (!c || c.status !== "proposed") continue;
    const value = id in edits ? str(edits[id], 50_000) : c.after;
    try {
      if (c.kind === "keyword") {
        done.push({ c, before: store.keywords(site.owner, site.repo)[c.url ?? ""] ?? "", value });
        continue;
      }
      const parts = await plan(site, c, ctx);
      // Written to a copy first, so a failing part leaves the other changes' files as they were.
      const next = new Map<string, string | null>();
      for (const p of parts) {
        const now = next.has(p.path) ? next.get(p.path) : texts.has(p.path) ? texts.get(p.path) : await text(site, p.path);
        if (now === "" && site.sha(p.path) && p.path === PAGE_SETTINGS) throw new HttpError(`${PAGE_SETTINGS} could not be read.`, 502);
        next.set(p.path, p.write(now ?? "", value));
      }
      const first = texts.has(parts[0].path) ? texts.get(parts[0].path) : await text(site, parts[0].path);
      done.push({ c, before: parts[0].read(first ?? ""), value });
      for (const [path, t] of next) texts.set(path, t);
    } catch (e: any) {
      failed.push({ id, error: e.message });
      store.setStatus(site.owner, site.repo, id, "failed", { by: site.user.email, reason: e.message });
    }
  }
  if (!done.length) return { applied: [], failed };
  const message = done.length === 1 ? `SEO: ${label(done[0].c)} (via Gitupcms)` : `SEO: ${done.length} changes (via Gitupcms)`;
  const result = await commit(site, message, texts);
  for (const d of done) {
    if (d.c.kind === "keyword") store.setKeyword(site.owner, site.repo, d.c.url ?? "", d.value);
    store.setStatus(site.owner, site.repo, d.c.id, "applied", { by: site.user.email, before: d.before, after: d.value, message });
  }
  // In review mode the fix lands with the pull request, so the findings stay until then.
  if (!result.review) patchRun(site, done);
  else patchRun(site, done.filter((d) => d.c.kind === "keyword"));
  return { applied: done.map((d) => d.c.id), failed, ...result };
};
const label = (c: Pick<store.Change, "kind" | "url" | "target">) => {
  const where = c.url ? new URL(c.url).pathname : "/";
  return {
    title: `title of ${where}`,
    description: `description of ${where}`,
    ogImage: `share image of ${where}`,
    schema: `structured data of ${where}`,
    keyword: `focus keyword of ${where}`,
    alt: `alt text of ${decodeURI(new URL(c.target ?? "", "http://x").pathname)}`,
    skill: `writing rules (${c.target})`,
    robots: "robots.txt",
    llms: "llms.txt",
    sitemap: "sitemap",
    redirect: `redirect from ${c.target ? new URL(c.target, "http://x").pathname : ""}`,
  }[c.kind];
};

/** Writes the old value back, if the field still has the value this change wrote. */
const undo = async (site: Site, id: number) => {
  const c = store.change(site.owner, site.repo, id);
  if (!c || c.status !== "applied") throw new HttpError("Only an applied change can be undone.", 400);
  const conflict = () => new HttpError(`The ${label(c)} changed again since, so it was not undone.`, 409);
  if (c.kind === "keyword") {
    if ((store.keywords(site.owner, site.repo)[c.url ?? ""] ?? "") !== c.after.trim()) throw conflict();
    store.setKeyword(site.owner, site.repo, c.url ?? "", c.before ?? "");
    store.setStatus(site.owner, site.repo, id, "undone", { by: site.user.email });
    patchRun(site, [{ c, value: c.before ?? "" }], true);
    return {};
  }
  const parts = await plan(site, c, await contextOf(site));
  const texts = new Map<string, string | null>();
  for (const p of parts) {
    const now = texts.has(p.path) ? texts.get(p.path) : await text(site, p.path);
    // What the change wrote, read back the way the file reads (trimmed files, pretty JSON …).
    if (p === parts[0] && p.read(now ?? "") !== p.read(p.write(now ?? "", c.after) ?? "")) throw conflict();
    texts.set(p.path, p.write(now ?? "", c.before ?? ""));
  }
  const result = await commit(site, `Undo SEO: ${label(c)} (via Gitupcms)`, texts);
  store.setStatus(site.owner, site.repo, id, "undone", { by: site.user.email });
  if (!result.review) patchRun(site, [{ c, value: c.before ?? "" }], true);
  return result;
};

type Proposal = { kind: store.Kind; url: string | null; target: string | null; before: string | null; after: string; note: string | null };
/** Adds proposals (a newer one for the same thing replaces the older), then applies them in auto mode. */
const propose = async (site: Site, list: Proposal[], source: "ai" | "you") => {
  const ids = list.map((c) => {
    const id = store.addChange(site.owner, site.repo, { ...c, source, by: source === "you" ? site.user.email : null });
    store.replaceOlder(site.owner, site.repo, id, c.kind, c.url, c.target);
    return id;
  });
  const auto = source === "you" || store.seoSettings(site.owner, site.repo).approval === "auto";
  return { ids, ...(auto && ids.length ? await apply(site, ids) : {}) };
};

const SYSTEM = `You are Gitupcms Marketing, the SEO assistant inside a CMS for Astro websites. The user is not an SEO expert: do what they ask, using the site check below.
Answer with one JSON object and nothing else:
{"reply": "1-3 plain sentences: what you did, or why not",
 "changes": [{"url": "<a page URL from the check>", "field": "title" | "description" | "ogImage" | "schema" | "keyword", "value": "<the new value>", "note": "<why, in a few words>"}],
 "alts": [{"src": "<an image URL from a page's images>", "value": "<alt text>"}],
 "redirects": [{"from": "<a broken link URL from the check>", "to": "<the path of an existing page, e.g. /about/>"}],
 "sitemap": true | false,
 "robots": null | "<the whole new robots.txt>",
 "llms": null | "<the whole new llms.txt>"}
Rules:
- Only the pages, fields and files the request is about. No change when the current value is already good. Leave out the keys you don't use.
- Work the way the skills under "Skills" say.
- ogImage: only an image URL the page already shows (its images list). redirects: only from a broken link the check lists, to a page it lists. schema: one JSON-LD object as a JSON string.
- robots.txt: AI crawler user agents are search ${BOTS.search.join(", ")}; assistants ${BOTS.assistants.join(", ")}; training ${BOTS.training.join(", ")}.
- Things you can't change here (headings, page text, links in the text, canonical): say what to change and where in "reply".`;

/** The check, cut down to what the AI needs. */
const brief = (run: store.Run, settings: store.SeoSettings, kw: Record<string, string>, robots: string | null, llms: string | null, origin: string | null, url?: string) => {
  const pages = run.facts.filter((p) => !url || p.url === url).slice(0, 40);
  const broken = Object.entries(run.links).filter(([l]) => !url || run.facts.find((p) => p.url === url)?.links.includes(l));
  return [
    // The check may have read a local dev copy; robots.txt, llms.txt and schema must name the public address.
    `Checked at ${new URL(run.base).origin}. Public address: ${origin ?? "unknown, so write links in robots.txt and llms.txt as paths like /about/"}.`,
    settings.brief && `About the site (from its owner): ${settings.brief}`,
    `Pages:\n${pages
      .map((p) =>
        JSON.stringify({ url: p.url, status: p.status, keyword: kw[p.url] ?? "", title: p.title, description: p.description, h1: p.h1[0] ?? "", lang: p.lang, ogImage: p.ogImage, schema: p.jsonLd.flatMap((j) => j.types), images: p.images.slice(0, 8).map((i) => ({ src: i.src, alt: i.alt })), words: p.words, text: p.excerpt.slice(0, url ? 800 : 300) }),
      )
      .join("\n")}`,
    `Issues found:\n${run.findings.filter((f) => !url || f.url === url).slice(0, 120).map((f) => `- ${f.severity} ${f.code}${f.url ? ` ${f.url}` : ""}: ${f.title}${f.current ? ` (now: ${f.current.slice(0, 120)})` : ""}`).join("\n") || "none"}`,
    broken.length && `Broken links: ${broken.slice(0, 50).map(([l, s]) => `${l} (${s})`).join(", ")}`,
    `Site files: sitemap ${run.files.sitemap ? "yes" : "no"}. robots.txt now:\n${robots ?? "(none)"}`,
    `llms.txt now: ${llms ? `\n${llms.slice(0, 3000)}` : "(none)"}`,
  ].filter(Boolean).join("\n\n");
};
const parseAnswer = (raw: string) => {
  try {
    return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
  } catch {
    throw new HttpError("The AI's answer wasn't readable. Try again, or ask more simply.", 502);
  }
};

/** Up to 6 images without alt text, as data URLs the model can look at. */
const imagesToSee = async (srcs: string[]) => {
  const out: { src: string; data: string }[] = [];
  for (const src of srcs) {
    if (out.length >= 6) break;
    try {
      const res = await fetch(src, { signal: AbortSignal.timeout(10_000) });
      const type = res.headers.get("content-type") ?? "";
      const bytes = Buffer.from(await res.arrayBuffer());
      if (res.ok && /^image\/(png|jpe?g|webp|gif)/.test(type) && bytes.length <= 1_500_000) out.push({ src, data: `data:${type.split(";")[0]};base64,${bytes.toString("base64")}` });
    } catch {}
  }
  return out;
};

/** A request in plain words → proposals. `url` keeps the AI on one page. */
const ask = async (site: Site, prompt: string, url?: string) => {
  const run = store.lastRun(site.owner, site.repo);
  if (!run) throw new HttpError("Run the site check first, so the AI knows the pages.", 409);
  const settings = store.seoSettings(site.owner, site.repo);
  const kw = store.keywords(site.owner, site.repo);
  const [robots, llms, ctx] = await Promise.all([text(site, ROBOTS), text(site, LLMS), contextOf(site)]);
  const scope = run.facts.filter((p) => !url || p.url === url);
  const wantsAlt = /\balt\b|image|picture|photo|görsel|resim|fotoğraf/i.test(prompt) || (!!url && run.findings.some((f) => f.url === url && f.code === "img-alt"));
  const seen = wantsAlt ? await imagesToSee([...new Set(scope.flatMap((p) => p.images.filter((i) => i.alt === null).map((i) => i.src)))]) : [];
  // An agent's button names its skill; a request in the user's own words gets them all.
  const named = namedSkills(prompt);
  const skills = named.length ? fullSkillText(named) : skillText(SEO_SKILLS);
  const user = `Skills:\n${skills}\n\n${brief(run, settings, kw, robots, llms, ctx.origin, url)}${seen.length ? `\n\nAttached images, in order: ${seen.map((i) => i.src).join(", ")}` : ""}\n\nRequest: ${prompt}`;
  const answer = parseAnswer(await complete(SYSTEM, user, { timeoutMs: 180_000, images: seen.map((i) => i.data) }));

  const known = new Map(run.facts.map((p) => [p.url, p]));
  // The AI copies the checked (often local) address despite the brief: site files get the public one, or paths.
  const local = new URL(run.base).origin;
  const pub = (v: string) => (local === ctx.origin ? v : v.split(local).join(ctx.origin ?? ""));
  const list: Proposal[] = [];
  const add = (p: Omit<Proposal, "note" | "target"> & { note?: unknown; target?: string | null }) => p.after !== (p.before ?? "") && list.push({ ...p, target: p.target ?? null, note: str(p.note, 300) || null });
  for (const c of Array.isArray(answer.changes) ? answer.changes.slice(0, 80) : []) {
    const page = known.get(String(c?.url));
    let value = str(c?.value, 20_000).trim();
    if (!page || !value || !(PAGE_FIELDS.has(c.field) || c.field === "keyword")) continue;
    if (c.field === "ogImage" && !page.images.some((i) => i.src === value)) continue;
    if (c.field === "schema") {
      try {
        value = pub(JSON.stringify(typeof c.value === "object" ? c.value : JSON.parse(value), null, 2));
      } catch {
        continue;
      }
    }
    const before = c.field === "keyword" ? (kw[page.url] ?? "") : c.field === "schema" ? "" : c.field === "ogImage" ? page.ogImage : page[c.field as "title" | "description"];
    add({ kind: c.field, url: page.url, before: before || null, after: c.field === "keyword" ? value.slice(0, 100) : value, note: c.note });
  }
  for (const a of Array.isArray(answer.alts) ? answer.alts.slice(0, 40) : []) {
    const page = scope.find((p) => p.images.some((i) => i.src === a?.src));
    const value = str(a?.value, 300).trim();
    if (page && value) add({ kind: "alt", url: page.url, target: a.src, before: page.images.find((i) => i.src === a.src)?.alt ?? null, after: value, note: a.note });
  }
  const pagesByPath = new Map(run.facts.filter((p) => p.status < 400).map((p) => [new URL(p.url).pathname, p]));
  for (const r of Array.isArray(answer.redirects) ? answer.redirects.slice(0, 40) : []) {
    const to = new URL(String(r?.to ?? ""), run.base).pathname;
    if (String(r?.from) in run.links && pagesByPath.has(to)) add({ kind: "redirect", url: null, target: String(r.from), before: null, after: routePath(to, ctx.base), note: r.note });
  }
  if (answer.sitemap === true && !run.files.sitemap && !ctx.sitemap) add({ kind: "sitemap", url: null, before: null, after: "on", note: "Lists every page for search engines, made on each build." });
  if (typeof answer.robots === "string" && answer.robots.trim() && answer.robots.trim() !== robots?.trim()) add({ kind: "robots", url: null, before: robots, after: pub(str(answer.robots, 20_000).trim()) });
  if (typeof answer.llms === "string" && answer.llms.trim() && answer.llms.trim() !== llms?.trim()) add({ kind: "llms", url: null, before: llms, after: pub(str(answer.llms, 50_000).trim()) });
  return { reply: str(answer.reply, 2000), ...(await propose(site, list, "ai")) };
};

const psCache = makeCache<PsResult>(HOUR);
const PS_API = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
const PS_HOST = "developers.google.com";

/** Runs PageSpeed Insights for the site's address, server-side only: the key never leaves here. */
const pagespeed = async (site: Site, strategy: string, force: boolean) => {
  const dev = strategy !== "desktop";
  const live = await previewUrl(site);
  if (!live) throw new HttpError(site.t("seo.ps.noUrl"), 409);
  await assertPublicUrl(live, site.t);
  const url = live;
  const key = cacheKey(url, dev ? "mobile" : "desktop");
  const hit = force ? null : psCache.get(key);
  if (hit) return { url, strategy: dev ? "mobile" : "desktop", result: hit, cached: true };
  const own = store.pagespeedKey(site.owner, site.repo);
  const apiKey = own ?? process.env.PAGESPEED_API_KEY ?? "";
  const q = new URLSearchParams();
  q.set("url", url);
  q.set("strategy", dev ? "mobile" : "desktop");
  for (const c of ["performance", "accessibility", "best-practices", "seo"]) q.append("category", c);
  if (apiKey) q.set("key", apiKey);
  // The start: a version that went live during the scan may not be the one it measured.
  const at = Date.now();
  let res: Response;
  try {
    res = await fetch(`${PS_API}?${q}`, { signal: AbortSignal.timeout(60_000) });
  } catch (e: any) {
    throw new HttpError(`PageSpeed could not be reached: ${e?.message ?? e}`, 502);
  }
  const body: any = await res.json().catch(() => null);
  if (!res.ok) {
    const status = String(body?.error?.status ?? "");
    const msg = String(body?.error?.message ?? "");
    if (res.status === 400 && /key|API_KEY|api key/i.test(`${status} ${msg}`)) throw new HttpError(own ? "That PageSpeed API key isn't valid. Check it in SEO → Settings." : "The PageSpeed API needs a valid key: add yours in SEO → Settings.", 400);
    if (res.status === 429 || status === "RESOURCE_EXHAUSTED") throw new HttpError(own ? "Your PageSpeed quota is used up for now. Try again later." : "PageSpeed's shared quota is used up (429). Add your own API key in SEO → Settings.", 429);
    if (msg.includes(PS_HOST) && /key/i.test(msg)) throw new HttpError("The site's address can't be tested from Google PageSpeed without an API key: add yours in SEO → Settings.", 400);
    if (res.status === 400 && /FAILED_DOCUMENT_REQUEST|DNS|did not respond|Could not load/i.test(`${status} ${msg}`)) throw new HttpError("The site couldn't be reached by PageSpeed. Check the address and that the site is online.", 400);
    throw new HttpError(`PageSpeed error: ${msg || res.status}`, 502);
  }
  const result = parsePageSpeed(body);
  psCache.set(key, result);
  store.savePageSpeed(site.owner, site.repo, dev ? "mobile" : "desktop", url, JSON.stringify(result), at);
  return { url, strategy: dev ? "mobile" : "desktop", result, cached: false, at };
};

const state = async (site: Site, lang: string) => {
  const [robots, llms, ctx, siteUrl, ownSkills] = await Promise.all([text(site, ROBOTS), text(site, LLMS), contextOf(site), previewUrl(site), siteSkills(site)]);
  const robotsText = robots ?? "";
  const own = store.pagespeedKey(site.owner, site.repo);
  return {
    run: store.lastRun(site.owner, site.repo),
    history: store.history(site.owner, site.repo),
    keywords: store.keywords(site.owner, site.repo),
    settings: store.seoSettings(site.owner, site.repo),
    proposed: store.changes(site.owner, site.repo, "proposed"),
    log: store.changes(site.owner, site.repo, "", 150).filter((c) => c.status !== "proposed"),
    ai: aiEnabled(),
    setup: !!site.sha(PAGE_SETTINGS),
    review: reviewMode(site),
    files: {
      robots,
      llms,
      sitemap: ctx.sitemap,
      // A robots.txt route in src/pages wins over public/robots.txt.
      robotsRoute: paths(site).find((f) => /^src\/pages\/robots\.txt\.[jt]s$/.test(f)) ?? null,
      bots: Object.fromEntries(Object.entries(BOTS).map(([group, list]) => [group, list.every((b) => blocked(robotsText, b))])),
    },
    skills: OWN_SKILLS.map((id) => ({ id, path: skillPath(id), text: ownSkills[id] ?? defaultSkill(id, lang), own: ownSkills[id] !== undefined })),
    pagespeed: {
      siteUrl: siteUrl ?? null,
      hasKey: !!own,
      sharedKey: !!own && !store.ownsPagespeedKey(site.owner, site.repo),
      keyHint: own ? maskKey(own) : null,
      platformKey: !own && !!process.env.PAGESPEED_API_KEY,
      last: Object.fromEntries(
        Object.entries(store.lastPageSpeed(site.owner, site.repo)).map(([k, v]) => [k, v ? { url: v.url, at: v.at, result: JSON.parse(v.json) as PsResult } : null]),
      ) as { mobile: { url: string; at: number; result: PsResult } | null; desktop: { url: string; at: number; result: PsResult } | null },
    },
  };
};

export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const body = await ctx.request.json();
    // The AI Editor's /pagespeed works without the plugin: a scan changes nothing.
    if (body.action !== "pagespeed" && !pluginEnabled(site.owner, site.repo, "seo")) throw new HttpError("Gitupcms Marketing is off for this site: turn it on in Plugins.", 409);
    const ids = (Array.isArray(body.ids) ? body.ids : [body.id]).map(Number).filter(Number.isInteger).slice(0, 100);
    switch (body.action) {
      case "state":
        return state(site, ctx.locals.lang);
      case "run": {
        const [base, c] = await Promise.all([siteBase(site), contextOf(site)]);
        // The caller asks again until the preview is up.
        if ("starting" in base) return base;
        // The dev preview and a not-yet-deployed site lack the built sitemap; the config says whether one is made.
        const run = await crawl(base.url, c.sitemap);
        if (!run.facts.length) throw new HttpError(`No page could be read at ${run.base}.`, 502);
        const full = { ...run, ...findingsOf({ ...run, keywords: store.keywords(site.owner, site.repo) }) };
        store.saveRun(site.owner, site.repo, full);
        return full;
      }
      case "ask": {
        const prompt = str(body.prompt, 2000).trim();
        if (!prompt) throw new HttpError("Say what to do.", 400);
        return ask(site, prompt, body.url ? str(body.url, 2000) : undefined);
      }
      case "approve":
        return apply(site, ids, body.edits && typeof body.edits === "object" ? body.edits : {});
      case "reject":
        for (const id of ids) if (store.change(site.owner, site.repo, id)?.status === "proposed") store.setStatus(site.owner, site.repo, id, "rejected", { by: site.user.email, reason: str(body.reason, 500) || null });
        return { rejected: ids };
      case "undo":
        return undo(site, ids[0]);
      case "save": {
        // A person's own edit: logged like the AI's, applied at once.
        const kind = String(body.kind) as store.Kind;
        if (!KINDS.has(kind)) throw new HttpError("Unknown field.", 400);
        const url = PAGE_FIELDS.has(kind) || kind === "keyword" || kind === "alt" ? str(body.url, 2000) : null;
        const target = kind === "alt" || kind === "redirect" || kind === "skill" ? str(body.target, 2000) : null;
        if ((url !== null && !/^https?:\/\//.test(url)) || (target !== null && !target)) throw new HttpError("Which page or image?", 400);
        const value = str(body.value, 50_000);
        if (kind === "schema" && value.trim()) {
          try {
            JSON.parse(value);
          } catch {
            throw new HttpError("The structured data isn't valid JSON.", 400);
          }
        }
        let before: string | null = null;
        if (kind === "keyword") before = store.keywords(site.owner, site.repo)[url!] ?? null;
        else {
          const [p] = await plan(site, { kind, url, target }, await contextOf(site));
          const now = await text(site, p.path);
          before = now === null ? null : p.read(now) || null;
        }
        return propose(site, [{ kind, url, target, before, after: value, note: null }], "you");
      }
      case "bots": {
        // AI crawler group on or off in robots.txt, as a change of its own.
        const group = String(body.group) as keyof typeof BOTS;
        if (!(group in BOTS)) throw new HttpError("Unknown crawler group.", 400);
        const [now, c] = await Promise.all([text(site, ROBOTS), contextOf(site)]);
        const after = setBots(now ?? defaultRobots(c.origin && c.sitemap ? `${c.origin}${c.base.replace(/\/$/, "")}/sitemap-index.xml` : null), BOTS[group], !!body.allow).trim();
        return propose(site, [{ kind: "robots", url: null, target: null, before: now, after, note: `${body.allow ? "Allow" : "Block"} AI ${group} crawlers` }], "you");
      }
      case "settings":
        requireAdmin(site);
        return store.saveSeoSettings(site.owner, site.repo, body.settings);
      case "pagespeed":
        return pagespeed(site, str(body.strategy, 20), body.force === true);
      case "pagespeed-key": {
        requireAdmin(site);
        const key = str(body.key, 200).trim();
        if (key && !/^[A-Za-z0-9_-]{10,}$/.test(key)) throw new HttpError("Enter a PageSpeed API key from Google Cloud (letters, digits, _ and -).", 400);
        store.savePagespeedKey(site.owner, site.repo, key);
        return { saved: true };
      }
      default:
        throw new HttpError("Unknown action.", 400);
    }
  });
