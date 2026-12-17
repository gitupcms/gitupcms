/** Progress mapping and geometry for the live "site being built" preview shown while a template installs. Pure so it can be unit tested. */
import type { CreateStep } from "./createprogress.ts";

export type BuildBlockId = "bar" | "hero" | "cards" | "footer";
export type BuildStage = BuildBlockId;

export type BuildBlock = { x: number; y: number; w: number; h: number; size: string };

/** Rectangles in percent of the preview frame, plus the Figma-style size label shown on selection. */
export const BUILD_BLOCKS: Record<BuildBlockId, BuildBlock> = {
  bar: { x: 4, y: 3, w: 92, h: 7, size: "320 × 48" },
  hero: { x: 4, y: 14, w: 92, h: 32, size: "320 × 180" },
  cards: { x: 4, y: 50, w: 92, h: 28, size: "320 × 96" },
  footer: { x: 4, y: 82, w: 92, h: 14, size: "320 × 64" },
};

export const BUILD_ORDER: BuildBlockId[] = ["bar", "hero", "cards", "footer"];

/** Real section positions in each template's preview thumbnail; unknown templates keep the generic skeleton. */
export const TEMPLATE_BLOCKS: Record<string, Record<BuildBlockId, BuildBlock>> = {
  "startup-template": {
    bar: { x: 4, y: 1.4, w: 71, h: 9, size: "909 × 65" },
    hero: { x: 9.1, y: 32, w: 39.3, h: 46, size: "503 × 331" },
    cards: { x: 52.6, y: 31.7, w: 40.8, h: 53, size: "522 × 382" },
    footer: { x: 9.1, y: 80.5, w: 35.5, h: 6.3, size: "454 × 45" },
  },
  "dental-clinic-starter": {
    bar: { x: 0, y: 5.5, w: 100, h: 10.5, size: "1280 × 76" },
    hero: { x: 5.6, y: 68, w: 88.9, h: 32, size: "1138 × 230" },
    cards: { x: 1.25, y: 18.5, w: 97.5, h: 50, size: "1248 × 360" },
    footer: { x: 0, y: 0, w: 100, h: 5.5, size: "1280 × 40" },
  },
  "repair-services-starter": {
    bar: { x: 6.4, y: 0, w: 87, h: 12.6, size: "1114 × 91" },
    hero: { x: 12.9, y: 70, w: 47.3, h: 27, size: "605 × 194" },
    cards: { x: 6.5, y: 33.5, w: 87, h: 66, size: "1114 × 475" },
    footer: { x: 0, y: 22.6, w: 100, h: 7.5, size: "1280 × 54" },
  },
  "astro-tailwind-business-starter": {
    bar: { x: 2.5, y: 6.5, w: 95, h: 9.9, size: "1216 × 71" },
    hero: { x: 7.6, y: 33.6, w: 45, h: 59.7, size: "576 × 430" },
    cards: { x: 58.4, y: 40.7, w: 34, h: 59.3, size: "435 × 427" },
    footer: { x: 0, y: 0, w: 100, h: 5.1, size: "1280 × 37" },
  },
};

/** Blocks and reveal order for a template id; falls back to the generic skeleton when the template has no layout. */
export const blocksFor = (templateId?: string | null): { blocks: Record<BuildBlockId, BuildBlock>; order: BuildBlockId[] } => {
  const custom = templateId ? TEMPLATE_BLOCKS[templateId] : undefined;
  if (!custom) return { blocks: BUILD_BLOCKS, order: BUILD_ORDER };
  return { blocks: { ...BUILD_BLOCKS, ...custom }, order: BUILD_ORDER };
};

/** Percent ranges each server step is reported in (createPercent in lib/createprogress.ts: repo 2, copy 10, writing 15–90, upload 92). */
export const BUILD_STEP_RANGES: Record<CreateStep, [number, number]> = {
  repo: [0, 6],
  copy: [6, 13],
  writing: [13, 91],
  upload: [91, 100],
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const rangeDistance = (percent: number, [lo, hi]: [number, number]) => (percent < lo ? lo - percent : percent > hi ? percent - hi : 0);

/** Resolves the real API step name, falling back to the step whose reported percent range is nearest when unknown. */
export const resolveBuildStep = (step: string | undefined, percent: number): CreateStep => {
  if (step && step in BUILD_STEP_RANGES) return step as CreateStep;
  let best: CreateStep = "repo";
  let bestDistance = Infinity;
  for (const key of ["repo", "copy", "writing", "upload"] as CreateStep[]) {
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
  return percent < 52 ? "hero" : "cards";
};

export const stageFor = (step: string | undefined, percent: number): BuildStage => stageForStep(resolveBuildStep(step, percent), percent);

/** 0..1 completion of one section at a percent: bar fills during copy, hero/cards type during writing, footer at upload. */
export const sectionProgress = (stage: BuildStage, percent: number) => {
  const p = Math.min(100, Math.max(0, percent));
  switch (stage) {
    case "bar":
      return p >= 10 ? 1 : 0;
    case "hero":
      return clamp01((p - 15) / (50 - 15));
    case "cards":
      return clamp01((p - 50) / (91 - 50));
    case "footer":
      return clamp01((p - 91) / (100 - 91));
  }
};

/** Characters revealed for a typewriter fraction: 0 → "", 1 → whole text, proportions in between. */
export const typedText = (text: string, fraction: number) => text.slice(0, Math.round(text.length * clamp01(fraction)));

// shortcut: each cursor rests on the section relevant to the stage it belongs to, in one deterministic spot.
export type CursorTrack = { id: string; labelKey: string; color: string; stage: BuildStage | "active" };

export const BUILD_CURSORS: CursorTrack[] = [
  { id: "ai", labelKey: "maps.liveAi", color: "#a855f7", stage: "active" },
  { id: "copy", labelKey: "maps.liveCopy", color: "#ec4899", stage: "hero" },
  { id: "design", labelKey: "maps.liveDesign", color: "#0ea5e9", stage: "cards" },
  { id: "seo", labelKey: "maps.liveSeo", color: "#f59e0b", stage: "bar" },
];

/** Cursor tip in percent of the preview frame for the current active section. */
export const cursorPointFor = (track: CursorTrack, activeStage: BuildStage, blocks: Record<BuildBlockId, BuildBlock> = BUILD_BLOCKS, index = 0) => {
  const stage = track.stage === "active" ? activeStage : track.stage;
  const b = blocks[stage];
  const offset = 4 + index * 3;
  return { x: b.x + b.w * 0.25 + offset, y: b.y + b.h * 0.6, active: stage };
};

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
