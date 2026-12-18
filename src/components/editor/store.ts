import { atom, map } from "nanostores";

/** Values of the entry being edited (frontmatter keys + `body`). */
export const $values = map<Record<string, any>>({});

export type Status = { state: "idle" | "saving" | "saved" | "error"; message?: string };
export const $status = atom<Status>({ state: "idle" });
