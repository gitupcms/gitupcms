/** The two colours a new site is made from, and the CSS each template gets from them. No server imports: the chat uses it too. */
export type Palette = { name: string; note: string; main: string; accent: string };

const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (c: number[]) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
/** `amount` (0–1) of `b` in `a`. */
export const mix = (a: string, b: string, amount: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return hexOf(x.map((v, i) => v + (y[i] - v) * amount));
};
/** WCAG contrast of a colour with white text. */
export const whiteContrast = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
};
/** The colour, darkened until white text on it has the contrast. */
const readable = (hex: string, contrast: number) => {
  let c = hex.toLowerCase();
  while (whiteContrast(c) < contrast) c = mix(c, "#000000", 0.06);
  return c;
};

/** A palette from untrusted input (the AI, a request): real hex colours, white text readable on both; null when it is none. */
export const cleanPalette = (v: any): Palette | null => {
  if (!v || typeof v !== "object" || !HEX.test(v.main) || !HEX.test(v.accent)) return null;
  const text = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");
  return { name: text(v.name, 40), note: text(v.note, 80), main: readable(v.main, 7), accent: readable(v.accent, 4.5) };
};

/** The AI's palettes (a JSON array, fenced or not): at most 4, one per name. */
export const parsePalettes = (reply: string): Palette[] => {
  try {
    const out = JSON.parse(reply.trim().replace(/^```\w*\n?|```$/g, "").trim());
    const list = (Array.isArray(out) ? out : [out]).flatMap((v) => cleanPalette(v) ?? []).filter((p) => p.name);
    return list.filter((p, i) => list.findIndex((x) => x.name === p.name) === i).slice(0, 4);
  } catch {
    return [];
  }
};

/** "#0a1f44 #c9a227" typed by hand: one or two hex colours. */
export const typedPalette = (text: string): Palette | null => {
  const found = text.match(/#[0-9a-f]{6}\b/gi);
  return found ? cleanPalette({ name: found.slice(0, 2).join(" "), main: found[0], accent: found[1] ?? found[0] }) : null;
};

const tint = (c: string, white: number) => mix(c, "#ffffff", white);
const dark = (c: string) => mix(c, "#000000", 0.18);

/** What each template's CSS variables become (src/styles/globals.css of the template). */
const VARS: Record<string, (p: Palette) => Record<string, string>> = {
  "repair-services-starter": ({ main, accent }) => ({ navy: main, "navy-deep": dark(main), indigo: tint(main, 0.15), brand: accent, "brand-dark": dark(accent), mist: tint(main, 0.93), "mist-deep": tint(main, 0.9), hairline: tint(main, 0.84) }),
  "dental-clinic-starter": ({ main, accent }) => ({ navy: main, "navy-deep": dark(main), primary: main, ice: tint(accent, 0.88), line: tint(accent, 0.8), frost: tint(accent, 0.92), glow: tint(accent, 0.55), edge: tint(accent, 0.65), accent: tint(accent, 0.88), "accent-light": tint(accent, 0.7), "accent-strong": accent, "accent-border": tint(accent, 0.65), "accent-foreground": main, background: tint(accent, 0.96), border: tint(accent, 0.8), ring: accent }),
  "astro-tailwind-business-starter": ({ main, accent }) => ({ primary: accent, "primary-dark": dark(accent), navy: main }),
  "startup-template": ({ accent }) => ({ primary: accent }),
};

export const hasPalette = (template: string) => template in VARS;

/** src/styles/palette.css for a template ("" for one without colours to change). :root:root wins over the template's own :root. */
export const paletteCss = (template: string, p: Palette) => {
  const vars = VARS[template]?.(p);
  return vars ? `/* The colours picked when the site was created: ${p.main} and ${p.accent}. */\n:root:root {\n${Object.entries(vars).map(([k, v]) => `  --${k}: ${v};`).join("\n")}\n}\n` : "";
};

/** The four colours on a palette's card, as the site will show them. */
export const swatches = (p: Palette) => [p.main, p.accent, tint(p.accent, 0.7), tint(p.main, 0.93)];
