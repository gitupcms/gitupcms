/** Carries a change made in one language over to the same file in the site's other languages. */
import { complete } from "./ai";
import { localeSiblings } from "./i18nkit";
import { applyEdit } from "./textedit";
import { isEditable } from "./visual";

const SYSTEM = `You keep the translations of a website in sync.
A file in one language was changed. Make the same change in the same file of another language, translated into that language.
Reply with JSON only, no prose and no code fences: {"edits": [{"search": "...", "replace": "..."}]}
Rules:
- "search" is copied exactly from the target file and occurs once in it. Keep it short but unique.
- Change only what corresponds to the change. Keep keys, markup, code, links and formatting as they are.
- Write natural text in the target language, not a word-for-word copy. Leave brand and product names as they are.
- If the change has no counterpart in the target file, reply {"edits": []}.`;

const languageName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};

export type Changed = { path: string; content: string; pairs: { before: string; after: string }[] };

/**
 * For each changed file that exists in other languages, asks the AI for the same change in each one.
 * Files already in `skip` (changed by hand in the same save) are left alone.
 */
export const translateChanges = async (
  paths: string[],
  changed: Changed[],
  read: (path: string) => Promise<string | null>,
  { skip = new Set<string>(), onDone }: { skip?: Set<string>; onDone?: (path: string, locale: string) => void } = {},
) => {
  const jobs = changed.flatMap((c) => {
    const found = localeSiblings(paths, c.path);
    return found ? found.siblings.filter((s) => isEditable(s.path) && !skip.has(s.path)).map((s) => ({ ...s, source: c, sourceLocale: found.locale })) : [];
  });
  const files = new Map<string, string>();
  const errors: string[] = [];
  const run = async (job: (typeof jobs)[number]) => {
    try {
      const target = await read(job.path);
      if (target == null) throw new Error("could not be read");
      const prompt = [
        `Changed file (${languageName(job.sourceLocale)}, ${job.source.path}), after the change:\n${job.source.content.slice(0, 60_000)}`,
        `The change:\n${job.source.pairs.map((p, i) => `#${i + 1}\nBefore: ${p.before}\nAfter: ${p.after}`).join("\n\n")}`,
        `Target file (${languageName(job.locale)}, ${job.path}):\n${target}`,
      ].join("\n\n");
      const reply = await complete(SYSTEM, prompt, { timeoutMs: 180_000 });
      const parsed = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
      let content = target;
      for (const e of Array.isArray(parsed.edits) ? parsed.edits : []) if (typeof e.search === "string" && e.search && typeof e.replace === "string") content = applyEdit(content, e.search, e.replace);
      if (content !== target) files.set(job.path, content);
      onDone?.(job.path, job.locale);
    } catch (e: any) {
      errors.push(`${job.path}: ${e instanceof SyntaxError ? "the AI answer was not valid JSON" : e.message}`);
    }
  };
  // shortcut: a fixed pool of 6 parallel AI calls; raise it if the AI endpoint allows more.
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, jobs.length) }, async () => {
    while (next < jobs.length) await run(jobs[next++]);
  }));
  return { files, errors };
};
