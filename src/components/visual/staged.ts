export type StagedFile = { path: string; sha: string | null; content: string; edits: { search: string; replace: string }[]; binary?: boolean; url?: string };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Applies one edit the way the server does: exact match first, else a whitespace-only match; null when not found. */
const applyOne = (content: string, search: string, replace: string): string | null => {
  if (!search) return replace;
  if (content.includes(search)) return content.replace(search, () => replace);
  const trimmed = search.trim();
  if (!trimmed) return null;
  const re = new RegExp(trimmed.split(/\s+/).map(escapeRe).join("\\s+"));
  return re.test(content) ? content.replace(re, () => replace.trim()) : null;
};

/** Accumulated preview base for layered proposals (earlier changes first; later edits apply on top). */
export const layerStagedFiles = (lists: StagedFile[][], renderBinary: (path: string, content: string) => string) => {
  const out: Record<string, string> = {};
  for (const files of lists)
    for (const f of files) {
      if (f.binary) {
        out[f.path] = renderBinary(f.path, f.content);
        continue;
      }
      if (!(f.path in out)) {
        out[f.path] = f.content;
        continue;
      }
      const edits = f.edits ?? [];
      if (!edits.length) {
        out[f.path] = f.content;
        continue;
      }
      let content = out[f.path];
      let ok = true;
      for (const e of edits) {
        const next = applyOne(content, typeof e?.search === "string" ? e.search : "", typeof e?.replace === "string" ? e.replace : "");
        if (next == null) {
          ok = false;
          break;
        }
        content = next;
      }
      // An edit that no longer matches the accumulated content (the proposal was made from another base): keep its own result.
      out[f.path] = ok ? content : f.content;
    }
  return out;
};
