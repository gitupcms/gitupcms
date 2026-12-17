/** Timing and geometry for the live "site being built" preview shown while a template installs. Pure so it can be unit tested. */

export type BuildBlockId = "bar" | "hero" | "cards" | "footer";

/** Rectangles in percent of the preview frame, plus the Figma-style size label shown on selection. */
export const BUILD_BLOCKS: Record<BuildBlockId, { x: number; y: number; w: number; h: number; size: string }> = {
  bar: { x: 4, y: 3, w: 92, h: 7, size: "320 × 48" },
  hero: { x: 4, y: 14, w: 92, h: 32, size: "320 × 180" },
  cards: { x: 4, y: 50, w: 92, h: 28, size: "320 × 96" },
  footer: { x: 4, y: 82, w: 92, h: 14, size: "320 × 64" },
};

export const BUILD_ORDER: BuildBlockId[] = ["bar", "hero", "cards", "footer"];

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
export const cursorPoint = (track: CursorTrack, elapsedMs: number, index = 0) => {
  const { from, to, move, active } = cursorState(track, elapsedMs);
  const a = BUILD_BLOCKS[from];
  const b = BUILD_BLOCKS[to];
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
