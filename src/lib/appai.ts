/** The AI Editor's requests that need an app: the AI gets the kit's guide, a working example and the app as it is now, and writes files. */
import { APP_FILE, appInfo, guide, isKitFile, MIGRATIONS, recipes } from "./app.ts";
import { complete } from "./ai.ts";
import { HttpError, readBlobs } from "./github.ts";
import { errorText } from "./i18n.ts";
import type { Site } from "./site.ts";
import { applyEdit } from "./textedit.ts";
import { isEditable } from "./visual.ts";

const SYSTEM = `You write apps into an Astro website: courses, bookings, memberships, catalogues, orders, whatever the request needs.
Reply with JSON only, no prose and no code fences:
{"summary": "two or three sentences for the site's owner in the language of the Request: what they and their visitors can do now", "recipe": null, "take": [], "skip": [], "edits": [{"path": "...", "search": "...", "replace": "..."}]}
- "search" is copied exactly from the given file and occurs once in it. A new file has an empty "search" and its whole content in "replace". A file you rewrite completely also has an empty "search".
- Examples are NOT part of the site: none of their files exist until you add them. "recipe" names an example to add files from:
  - the request is what the example does: all its files are added; leave some out with "skip".
  - the request is something else (appointments, a catalogue …): list in "take" only the few general files you want unchanged, such as src/pages/giris/index.astro, src/pages/cikis.ts and src/server/app/Panel.astro, and write the rest yourself. Never bring the example's subject (courses, lessons) into another app or its texts.
  Change added files with edits. "recipe": null adds nothing.
- The recipe was written for one design. Check its imports against "Site files": replace layouts and components this site does not have, and use this site's own classes, language and texts.
- Do what the request asks, completely, and nothing it does not ask for. If something can't be done with the kit, say so in the summary.
- If you need to see another file first, reply only {"need": ["src/..."]} with up to 6 paths from "Site files".
- When the request lists failed checks, fix their cause with the smallest change.

${guide()}`;

type Edit = { search: string; replace: string };
type Emit = (event: { type: "action"; label: string } | { type: "thought"; text: string } | { type: "step"; index: number }) => void;
const MAX_CONTEXT = 260_000;

const parse = (text: string) => JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));

/** Turns the AI's answer into whole files. `current`: what a path holds now (unpublished changes included), null for a new file. */
export const appFiles = async (answer: any, current: (path: string) => Promise<string | null>, published: (path: string) => boolean, t: Site["t"]) => {
  const errors: string[] = [];
  const next = new Map<string, { content: string; edits: Edit[] }>();
  const recipe = recipes().find((r) => r.name === answer?.recipe);
  const skip = new Set(Array.isArray(answer?.skip) ? answer.skip.map(String) : []);
  const take = new Set(Array.isArray(answer?.take) ? answer.take.map(String) : []);
  for (const [path, content] of recipe?.files ?? []) if (!skip.has(path) && (!take.size || take.has(path))) next.set(path, { content, edits: [{ search: "", replace: content }] });
  for (const e of (Array.isArray(answer?.edits) ? answer.edits : []).slice(0, 300)) {
    const path = String(e?.path ?? "").slice(0, 300).replace(/^\/+/, "");
    const search = typeof e?.search === "string" ? e.search : "";
    const replace = typeof e?.replace === "string" ? e.replace : "";
    if (!isEditable(path) || isKitFile(path)) {
      errors.push(`${path}: ${t("visual.err.notEditableShort")}`);
      continue;
    }
    if (path.startsWith(MIGRATIONS) && published(path)) {
      errors.push(t("app.err.migration", { path }));
      continue;
    }
    const now = next.get(path) ?? { content: (await current(path)) ?? "", edits: [] };
    try {
      now.content = search ? applyEdit(now.content, search, replace) : replace;
      now.edits.push({ search, replace });
      next.set(path, now);
    } catch (err: any) {
      errors.push(`${path}: ${errorText(t, err)}`);
    }
  }
  return { files: next, errors };
};

/** "@/…" imports of files nobody wrote: the usual reason an app does not build. */
export const missingImports = (files: Map<string, { content: string }>, exists: (path: string) => boolean) =>
  [...files].flatMap(([path, f]) =>
    /\.(astro|[cm]?[jt]sx?)$/.test(path)
      ? [...f.content.matchAll(/\bfrom\s+["']@\/([^"']+)["']|\bimport\s+["']@\/([^"']+)["']/g)]
          .map((m) => `src/${m[1] ?? m[2]}`)
          // Only files the CMS can see; a stylesheet or image import is left to the build.
          .filter((target) => /\.(astro|[cm]?[jt]sx?|json)$/.test(target) || !/\.\w+$/.test(target))
          .filter((target) => ![target, ...["ts", "tsx", "js", "mjs", "astro", "json"].flatMap((e) => [`${target}.${e}`, `${target}/index.${e}`])].some(exists))
          .map((target) => `${path} imports "@/${target.slice(4)}", which does not exist. Write it or import something that exists.`)
      : [],
  );

export const proposeApp = async (site: Site, o: { instruction: string; page: string; route: string | null; staged: Map<string, string>; images: string[]; imageUrls: string[] }, emit: Emit) => {
  emit({ type: "action", label: site.t("visual.act.app") });
  const blobs = site.tree.entries.filter((e) => e.type === "blob" && isEditable(e.path) && (e.size ?? 0) < 200_000);
  const all = [...new Set([...blobs.map((e) => e.path), ...o.staged.keys()])].filter((p) => !isKitFile(p));
  const cache = new Map<string, string | null>(o.staged);
  const load = async (paths: string[]) => {
    const missing = blobs.filter((e) => paths.includes(e.path) && !cache.has(e.path));
    for (const [path, content] of await readBlobs(site.octokit, site.owner, site.repo, missing)) cache.set(path, content ?? null);
  };
  const current = async (path: string) => (await load([path]), cache.get(path) ?? null);

  const hasApp = Boolean(await current(APP_FILE));
  // Page files of the app: the ones its routes name.
  const routes = appInfo(await current(APP_FILE)).routes.map((r) => r.path);
  const isAppPage = (p: string) => routes.includes(p.slice("src/pages".length).replace(/\.(astro|[jt]s)$/, "").replace(/\/index$/, ""));
  const shown = [
    ...all.filter((p) => p.startsWith("src/server/") || (p.startsWith("src/pages/") && isAppPage(p))),
    ...all.filter((p) => /^src\/layouts\/[^/]+\.astro$/.test(p)).slice(0, 2),
    ...all.filter((p) => /^src\/components\/(site\/)?(PageHero|Hero|Header|SiteHeader)\.astro$/.test(p)).slice(0, 2),
    ...(o.route ? [o.route] : []),
  ];
  const examples = hasApp ? [] : recipes();
  const promptFor = async () => {
    await load(shown);
    let budget = MAX_CONTEXT;
    const show = (p: string, c: string) => ((budget -= c.length) >= 0 ? `--- ${p}\n${c}` : `--- ${p}\n(too long to show; ask with "need")`);
    return [
      `Request: ${o.instruction}`,
      `The owner is looking at: ${o.page}`,
      o.imageUrls.length ? `Attached images (shown to you), use these URLs: ${o.imageUrls.join(", ")}` : "",
      `${hasApp ? "The app as it is now, and" : "The site has no app yet."} files of the site:\n${[...new Set(shown)].flatMap((p) => (cache.get(p) != null ? [show(p, cache.get(p)!)] : [])).join("\n\n")}`,
      ...examples.map((r) => `Example "${r.name}" (not in the site): ${r.about}\n${[...r.files].map(([p, c]) => show(`example ${r.name}: ${p}`, c)).join("\n\n")}\nEnd of the example.`),
      `Site files:\n${all.slice(0, 600).join("\n")}`,
    ].filter(Boolean).join("\n\n");
  };
  const ask = async (extra = "") => {
    const reply = await complete(SYSTEM, `${await promptFor()}${extra}`, { timeoutMs: 900_000, images: o.images, onReasoning: (text) => emit({ type: "thought", text }) });
    try {
      return parse(reply);
    } catch {
      return null;
    }
  };
  let answer = await ask();
  for (let i = 0; i < 2 && Array.isArray(answer?.need) && !answer.edits?.length && !answer.recipe; i++) {
    const wanted = answer.need.slice(0, 6).map(String).filter((p: string) => all.includes(p));
    if (!wanted.length) break;
    wanted.forEach((path: string) => (shown.unshift(path), emit({ type: "action", label: site.t("visual.act.read", { path }) })));
    answer = await ask();
  }
  answer ??= await ask("\n\nYour last answer was not valid JSON. Answer again with only the JSON, every string escaped.");
  if (!answer) throw new HttpError(site.t("visual.err.badJson"), 502);

  const published = (path: string) => Boolean(site.sha(path));
  const result = await appFiles(answer, current, published, site.t);
  const exists = (path: string) => result.files.has(path) || all.includes(path) || isKitFile(path);
  const problems = [...result.errors, ...missingImports(result.files, exists)];
  if (problems.length) {
    // One more round for what did not fit, on top of the files as they are now; the build check catches the rest.
    for (const [path, f] of result.files) cache.set(path, f.content), shown.unshift(path);
    const more = await ask(`\n\nYou have just written the files above for this request. These parts did not work:\n${problems.join("\n")}\nReply with the JSON again, with edits for these problems only ("recipe": null); everything else stays as it is.`);
    if (more) {
      const fixed = await appFiles({ edits: more.edits }, current, published, site.t);
      for (const [path, f] of fixed.files) result.files.set(path, { content: f.content, edits: [...(result.files.get(path)?.edits ?? []), ...f.edits] });
      result.errors = fixed.errors;
    }
  }
  return { summary: String(answer.summary ?? "").slice(0, 1000), ...result };
};
