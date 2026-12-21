export type StagedFile = { path: string; sha: string | null; content: string; edits: { search: string; replace: string }[]; binary?: boolean; url?: string };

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
      let content = out[f.path];
      for (const e of f.edits ?? []) {
        const search = typeof e?.search === "string" ? e.search : "";
        const replace = typeof e?.replace === "string" ? e.replace : "";
        if (!search) content = replace;
        else if (content.includes(search)) content = content.replace(search, () => replace);
      }
      out[f.path] = content;
    }
  return out;
};
