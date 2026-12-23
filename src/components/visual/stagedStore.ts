import type { StagedFile } from "./staged";

/** Where a site's applied-but-unpublished files are kept in this browser: proposal id → files. */
export const stagedKeyOf = (api: string) => `gitupcms-staged:${api}`;

/** Staged proposal file contents live in their own key, so a reload keeps applied-but-unpublished changes. */
export const loadStaged = (key: string): Record<string, StagedFile[]> => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};
