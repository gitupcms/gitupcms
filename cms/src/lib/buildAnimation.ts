/** Timing and geometry for the live "site being built" preview shown while a template installs. Pure so it can be unit tested. */

export type BuildBlockId = "bar" | "hero" | "cards" | "footer";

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

export const REVEAL_START_MS = 200;
export const REVEAL_STEP_MS = 450;
export const REVEAL_DURATION_MS = 420;

/** 0..1 reveal progress for a block at elapsedMs; blocks appear one after another. */
export const revealProgress = (index: number, elapsedMs: number) => {
  const t = (elapsedMs - (REVEAL_START_MS + index * REVEAL_STEP_MS)) / REVEAL_DURATION_MS;
  return Math.min(1, Math.max(0, t));
};

export const SEGMENT_MS = 2400;
export const MOVE_FRACTION = 0.35;

export type CursorTrack = { id: string; labelKey: string; color: string; blocks: BuildBlockId[]; offset: number };

export const BUILD_CURSORS: CursorTrack[] = [
  { id: "ai", labelKey: "maps.liveAi", color: "#a855f7", blocks: ["hero", "cards", "bar", "footer"], offset: 0 },
  { id: "copy", labelKey: "maps.liveCopy", color: "#ec4899", blocks: ["bar", "hero", "footer", "cards"], offset: 650 },
  { id: "design", labelKey: "maps.liveDesign", color: "#0ea5e9", blocks: ["cards", "footer", "hero", "bar"], offset: 1300 },
  { id: "seo", labelKey: "maps.liveSeo", color: "#f59e0b", blocks: ["footer", "bar", "cards", "hero"], offset: 1950 },
];

const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

export type CursorState = { from: BuildBlockId; to: BuildBlockId; move: number; active: BuildBlockId };

/** Where a cursor is and which block it has selected at elapsedMs. It moves to the next block during the first part of each segment, then rests on it. */
export const cursorState = (track: CursorTrack, elapsedMs: number): CursorState => {
  const n = track.blocks.length;
  const total = Math.max(0, elapsedMs) + track.offset;
  const seg = Math.floor(total / SEGMENT_MS);
  const phase = (total % SEGMENT_MS) / SEGMENT_MS;
  const from = track.blocks[(seg - 1 + n) % n];
  const to = track.blocks[seg % n];
  const move = phase < MOVE_FRACTION ? easeOut(phase / MOVE_FRACTION) : 1;
  return { from, to, move, active: move >= 1 ? to : from };
};

/** Cursor tip position in percent of the preview frame. */
export const cursorPoint = (track: CursorTrack, elapsedMs: number, index = 0, blocks: Record<BuildBlockId, BuildBlock> = BUILD_BLOCKS) => {
  const { from, to, move, active } = cursorState(track, elapsedMs);
  const a = blocks[from];
  const b = blocks[to];
  const offset = 4 + index * 3;
  const ax = a.x + a.w * 0.25 + offset;
  const ay = a.y + a.h * 0.6;
  const bx = b.x + b.w * 0.25 + offset;
  const by = b.y + b.h * 0.6;
  return { x: ax + (bx - ax) * move, y: ay + (by - ay) * move, active };
};

/** Highest creation percent among the sites still being made, for the reduced-motion fallback bar. */
export const creatingPercent = (states: { state: string; percent?: number }[]) => {
  const live = states.filter((s) => s.state === "creating");
  if (live.length) return Math.max(...live.map((s) => s.percent ?? 0));
  return states.length > 0 && states.every((s) => s.state === "done") ? 100 : 0;
};
