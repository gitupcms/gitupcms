/** Progress mapping and geometry for the live "site being built" preview shown while a template installs. Pure so it can be unit tested. */
import type { CreateStep } from "./createprogress.ts";

export type BuildBlockId = "bar" | "hero" | "cards" | "footer";
export type BuildStage = BuildBlockId;

export type BuildBlock = { x: number; y: number; w: number; h: number; size: string };

/** Fallback skeleton frame: the 1280×720 size of the template screenshots. */
const PREVIEW_FRAME = { width: 1280, height: 720 };

const block = (x: number, y: number, w: number, h: number): BuildBlock => ({
  x,
  y,
  w,
  h,
  size: `${Math.round((w / 100) * PREVIEW_FRAME.width)} × ${Math.round((h / 100) * PREVIEW_FRAME.height)}`,
});

/** Rectangles in percent of the preview frame, plus the Figma-style size label shown on selection. */
export const BUILD_BLOCKS: Record<BuildBlockId, BuildBlock> = {
  bar: block(4, 3, 92, 7),
  hero: block(4, 14, 92, 32),
  cards: block(4, 50, 92, 28),
  footer: block(4, 82, 92, 14),
};

/** Percent ranges each server step is reported in (createPercent in lib/createprogress.ts: repo 2, copy 10, writing 15–77, photos 78–91, upload 92). */
export const BUILD_STEP_RANGES: Record<CreateStep, [number, number]> = {
  repo: [0, 6],
  copy: [6, 13],
  writing: [13, 77],
  photos: [77, 91],
  upload: [91, 100],
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const rangeDistance = (percent: number, [lo, hi]: [number, number]) => (percent < lo ? lo - percent : percent > hi ? percent - hi : 0);

/** Resolves the real API step name, falling back to the step whose reported percent range is nearest when unknown. */
export const resolveBuildStep = (step: string | undefined, percent: number): CreateStep => {
  if (step && step in BUILD_STEP_RANGES) return step as CreateStep;
  let best: CreateStep = "repo";
  let bestDistance = Infinity;
  for (const key of ["repo", "copy", "writing", "photos", "upload"] as CreateStep[]) {
    const d = rangeDistance(percent, BUILD_STEP_RANGES[key]);
    if (d < bestDistance) {
      bestDistance = d;
      best = key;
    }
  }
  return best;
};

/** Which mock page section the active cursor/selection sits on for a step; writing splits hero → cards as percent grows. */
export const stageForStep = (step: CreateStep, percent: number): BuildStage => {
  if (step === "repo" || step === "copy") return "bar";
  if (step === "upload") return "footer";
  return percent < 50 ? "hero" : "cards";
};

export const stageFor = (step: string | undefined, percent: number): BuildStage => stageForStep(resolveBuildStep(step, percent), percent);

/** 0..1 completion of one section at a percent: bar fills during copy, hero/cards type during writing, footer at upload. */
export const sectionProgress = (stage: BuildStage, percent: number) => {
  const p = Math.min(100, Math.max(0, percent));
  switch (stage) {
    case "bar":
      return clamp01((p - 6) / (10 - 6));
    case "hero":
      return clamp01((p - 15) / (50 - 15));
    case "cards":
      return clamp01((p - 50) / (91 - 50));
    case "footer":
      return clamp01((p - 91) / (100 - 91));
  }
};

/** 0..1 completion of card `index` among `count`: cards fill one after another as the cards fraction grows. */
export const cardProgress = (index: number, count: number, fraction: number) => (count <= 0 ? 0 : clamp01(fraction * count - index));

/** Characters revealed for a typewriter fraction: 0 → "", 1 → whole text, proportions in between. */
export const typedText = (text: string, fraction: number) => text.slice(0, Math.round(text.length * clamp01(fraction)));

/** Each cursor is only shown on the sections it is responsible for; "active" follows the section being written. */
export type CursorTrack = { id: string; labelKey: string; color: string; stages: BuildStage[] | "active" };

export const BUILD_CURSORS: CursorTrack[] = [
  { id: "ai", labelKey: "maps.liveAi", color: "#a855f7", stages: "active" },
  { id: "copy", labelKey: "maps.liveCopy", color: "#ec4899", stages: ["bar", "hero", "cards", "footer"] },
  { id: "design", labelKey: "maps.liveDesign", color: "#0ea5e9", stages: ["hero", "cards"] },
  { id: "seo", labelKey: "maps.liveSeo", color: "#f59e0b", stages: ["bar", "hero"] },
];

export const cursorVisibleFor = (track: CursorTrack, activeStage: BuildStage) => track.stages === "active" || track.stages.includes(activeStage);

export type BuildState = { state: string; percent?: number; step?: string };

/** Highest creation percent among the sites still being made, for the reduced-motion fallback bar. */
export const creatingPercent = (states: BuildState[]) => {
  const live = states.filter((s) => s.state === "creating");
  if (live.length) return Math.max(...live.map((s) => s.percent ?? 0));
  return states.length > 0 && states.every((s) => s.state === "done") ? 100 : 0;
};

/** The live site's percent and step (the furthest one when several sites are being built at once). */
export const activeProgress = (states: BuildState[]): { percent: number; step?: string } => {
  const live = states.filter((s) => s.state === "creating");
  if (!live.length) return { percent: creatingPercent(states), step: undefined };
  const top = live.reduce((a, b) => ((b.percent ?? 0) > (a.percent ?? 0) ? b : a));
  return { percent: top.percent ?? 0, step: top.step };
};

/** Fills up to three service cards: owner services first, missing slots use the template's own example services. */
export const fillCards = (services: string[] | undefined, fallback: { title: string; text: string }[]) => {
  const real = (services ?? []).map((s) => s.trim()).filter(Boolean);
  return fallback.slice(0, 3).map((f, i) => ({ title: { value: real[i], fallback: f.title }, text: f.text, placeholder: !real[i] }));
};

export type PreviewContent = {
  brand?: string;
  category?: string;
  description?: string;
  services?: string[];
  phone?: string;
  email?: string;
  address?: string;
  locales?: string[];
};
