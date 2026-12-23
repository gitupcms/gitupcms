import { mergeStagedFiles } from "../../lib/publish.ts";

export type StagedFile = { path: string; sha: string | null; content: string; edits: { search: string; replace: string }[]; binary?: boolean; url?: string };

/** Accumulated preview base for layered proposals: the same merge the server publishes, so the preview shows what goes live. */
export const layerStagedFiles = (lists: StagedFile[][], renderBinary: (path: string, content: string) => string) =>
  Object.fromEntries([...mergeStagedFiles(lists.flat()).files].map(([path, f]) => [path, f.binary ? renderBinary(path, f.content) : f.content]));
