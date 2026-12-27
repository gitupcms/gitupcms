/**
 * How far "create from a template" is, for the chat's progress bar: the POST
 * stays open for minutes, the page asks GET /api/templates?progress= meanwhile.
 */

export type CreateStep = "repo" | "copy" | "writing" | "photos" | "upload";

/** 0–100 for a step; the AI texts (`done` of `total` calls) get most of the bar. */
export const createPercent = (step: CreateStep, done = 0, total = 0) =>
  step === "repo" ? 2 : step === "copy" ? 10 : step === "upload" ? 92 : step === "photos" ? Math.round(78 + 13 * (total > 0 ? Math.min(done, total) / total : 0)) : Math.round(15 + 62 * (total > 0 ? Math.min(Math.max(done, 0), total) / total : 0));

/** A client-made id: letters, digits and dashes (a UUID), so it cannot clash with another user's key. */
export const validProgressId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9-]{8,64}$/.test(id);

// shortcut: in memory, so it lives only as long as this server process; fine for a progress bar.
const progress = new Map<string, { percent: number; step: CreateStep }>();
const key = (user: string | number, id: string) => `${user}\u0000${id}`;

export const setCreateProgress = (user: string | number, id: string, percent: number, step: CreateStep) => void progress.set(key(user, id), { percent, step });

/** Only the user who started it sees it. */
export const getCreateProgress = (user: string | number, id: string) => progress.get(key(user, id)) ?? null;

/** Forgets the entry a few minutes after the POST ends (done or failed), so a late poll still gets an answer. */
export const endCreateProgress = (user: string | number, id: string, ms = 5 * 60_000) => {
  const timer = setTimeout(() => progress.delete(key(user, id)), ms);
  timer.unref?.();
};
