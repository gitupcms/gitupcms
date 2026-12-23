import { applyEdit } from "./textedit.ts";

export type StagedFile = { path: string; sha?: string | null; content: string; edits?: { search: string; replace: string }[]; binary?: boolean };

/** Publish input bounds: at least one file change or text edit, bounded lists. */
export const publishInput = (files: unknown, edits: unknown) => {
  const fileList = Array.isArray(files) ? files : [];
  const editList = Array.isArray(edits) ? edits : [];
  if ((!fileList.length && !editList.length) || fileList.length > 100 || editList.length > 500) throw new Error("visual.err.nothingSave");
  return { fileList: fileList as any[], editList: editList as any[] };
};

/** Layers one staged edit set on top of the content an earlier staged change left. */
export const applyStagedEdit = (content: string, edits: { search?: string; replace?: string }[] = []) => {
  let next = content;
  for (const e of edits) {
    const search = typeof e?.search === "string" ? e.search : "";
    const replace = typeof e?.replace === "string" ? e.replace : "";
    next = search ? applyEdit(next, search, replace) : replace;
  }
  return next;
};

/**
 * Staged file changes in order: a later change on the same file layers its edits on the earlier result. When one of them
 * no longer fits, that change leaves the file as it is (all its edits, never half) and the path is in `skipped`.
 */
export const mergeStagedFiles = (files: StagedFile[]) => {
  const merged = new Map<string, { content: string; binary: boolean }>();
  const skipped: string[] = [];
  for (const f of files) {
    if (f.binary) {
      merged.set(f.path, { content: f.content, binary: true });
      continue;
    }
    const current = merged.get(f.path);
    try {
      merged.set(f.path, { content: current ? applyStagedEdit(current.content, f.edits ?? []) : f.content, binary: false });
    } catch {
      skipped.push(f.path);
    }
  }
  return { files: merged, skipped: [...new Set(skipped)] };
};

/** Commit message for a publish: the change's own summary when single, else a count. */
export const publishMessage = (summary: string, count: number) => {
  const clean = `${summary ?? ""}`.replace(/\s+/g, " ").trim();
  const body = count === 1 ? clean || "Visual edit" : `Update site (${count} changes)`;
  return `${body} (via Gitupcms)`;
};
