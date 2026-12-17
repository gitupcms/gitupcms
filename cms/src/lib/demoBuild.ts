/**
 * Builds the real template demo page up element by element inside the install preview iframe, like a
 * multiplayer design canvas: every text block types in with a coloured I-beam, every image starts as a
 * grey placeholder and fades in, cards and bands appear, each with a blue selection box and size label,
 * while several cursors work on them and the page scrolls with the build. Time drives the motion so it
 * never stutters; the reported build percent only sets how far it may get.
 */

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Demo page URL for a template: the locale's demo when the template supports it and it is not the default (English) one, else the base demo. */
export const demoUrl = (template: string, locale?: string | null, languages?: readonly string[] | null) => {
  const lang = (locale ?? "").toLowerCase();
  if (!lang || lang === "en" || (languages && !languages.includes(lang))) return `/demo/${template}/index.html`;
  return `/demo/${template}/${lang}/index.html`;
};

/** Units per second while the build is on pace, the slowest crawl, and the fastest catch-up. */
export const BASE_SPEED = 7;
const CRAWL = 0.25;
const MAX_SPEED = 40;
const CATCH_UP = 12;
/** Extra units after the last start so the last element can finish. */
export const TAIL = 7;
/** Once the build is done the rest of the page is built within about this many seconds. */
const FINISH_SECONDS = 1.2;

/** Moves the build front (in element units) for one frame: trickles slowly past the reported progress with a small lead, catches up at a gentle pace, and rushes to the end when done. */
export const advanceFront = (front: number, dt: number, total: number, percent: number, done: boolean) => {
  const end = total + TAIL;
  if (done) return Math.min(end, front + dt * Math.max(MAX_SPEED, end / FINISH_SECONDS));
  const target = total * clamp01(percent / 100);
  const lead = Math.max(4, total * 0.03);
  const soft = target + lead;
  const speed =
    front < target ? Math.min(CATCH_UP, BASE_SPEED + (target - front) * 1.5) : front < soft ? Math.max(CRAWL, (BASE_SPEED * (soft - front)) / lead) : CRAWL;
  const cap = Math.min(end, target + lead);
  return Math.max(front, Math.min(cap, front + speed * dt));
};

export type UnitKind = "text" | "media" | "box";

/** How many units of front travel one element takes; long copy types a little longer. */
export const spanFor = (kind: UnitKind, chars = 0) => (kind === "text" ? 2.4 + Math.min(4, chars / 30) : kind === "media" ? 5 : 2.4);

export const unitProgress = (front: number, start: number, span: number) => clamp01((front - start) / span);

/** Characters shown in each text node when `typed` characters of the whole block are out. */
export const splitTyped = (lengths: number[], typed: number) => {
  let left = Math.max(0, Math.round(typed));
  return lengths.map((len) => {
    const show = Math.min(len, left);
    left -= show;
    return show;
  });
};

export const sizeLabel = (width: number, height: number) => `${Math.round(width)} × ${Math.round(height)}`;

/** Scroll goal that keeps a building element in view: stays put while it is visible, else moves just enough (top edge at most 30% down, bottom at most 10% from the bottom). */
export const followScroll = (scrollY: number, top: number, bottom: number, viewport: number, max: number) => {
  const low = bottom - viewport * 0.9;
  const high = top - viewport * 0.3;
  const clamped = low > high ? high : Math.min(high, Math.max(low, scrollY));
  return Math.min(max, Math.max(0, clamped));
};

/** Idle cursors drift around the area being built, each on its own slow loop. */
export const wanderPoint = (index: number, seconds: number, cx: number, cy: number) => ({
  x: cx + Math.sin(seconds * (0.7 + index * 0.13) + index * 1.7) * 280,
  y: cy + Math.cos(seconds * (0.55 + index * 0.11) + index * 2.3) * 150,
});

/** Media keeps its grey placeholder for this share of its span, then the real image fades in. */
const PLACEHOLDER_SHARE = 0.55;

export const mediaPhase = (p: number) => (p < PLACEHOLDER_SHARE ? { placeholder: 1, image: 0 } : { placeholder: 1 - (p - PLACEHOLDER_SHARE) / (1 - PLACEHOLDER_SHARE), image: (p - PLACEHOLDER_SHARE) / (1 - PLACEHOLDER_SHARE) });

export type BuildCursor = { color: string; label?: string };

type TextPart = { node: Text; full: string; rest: HTMLSpanElement | null; wrap: HTMLSpanElement | null };
type Unit = {
  kind: UnitKind;
  el: HTMLElement;
  start: number;
  span: number;
  parts: TextPart[];
  chars: number;
  typed: number;
  state: 0 | 1 | 2;
  prev: { visibility: string; opacity: string };
};

const SKIP = "script, style, noscript, template, svg, option, select, textarea, [data-gb-overlay]";

const isUnitBox = (cs: CSSStyleDeclaration, rect: DOMRect) => {
  if (rect.width < 40 || rect.height < 24 || rect.height > 3000) return false;
  const bg = cs.backgroundColor;
  const filled = bg !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(bg) && !/\/\s*0\)$/.test(bg);
  const bordered = (["Top", "Right", "Bottom", "Left"] as const).every(
    (side) => parseFloat(cs.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 && cs.getPropertyValue(`border-${side.toLowerCase()}-style`) !== "none",
  );
  return filled || bordered;
};

/** Text nodes grouped under their nearest non-inline element, so a sentence with links/bold types as one block. */
const textRoots = (doc: Document, skip: (el: Element) => boolean) => {
  const win = doc.defaultView!;
  const roots = new Map<Element, Text[]>();
  const walker = doc.createTreeWalker(doc.body, 4);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (!parent || !(node.nodeValue ?? "").trim() || parent.closest(SKIP) || skip(parent)) continue;
    let root: Element = parent;
    while (root.parentElement && root !== doc.body && ["inline", "contents"].includes(win.getComputedStyle(root).display)) root = root.parentElement;
    const list = roots.get(root) ?? [];
    list.push(node);
    roots.set(root, list);
  }
  return roots;
};

/** Every element the build animates, in page order. `keep` elements (site header, fixed/sticky bars) are shown finished from the start. */
const collectUnits = (doc: Document, keep: Element[]) => {
  const win = doc.defaultView!;
  const kept = new Set<Element>(keep);
  const skip = (el: Element) => [...kept].some((k) => k.contains(el));
  const texts = textRoots(doc, skip);
  const units: Unit[] = [];
  const visit = (el: Element) => {
    if (el.matches("script, style, noscript, template, [data-gb-overlay]") || skip(el)) return;
    const cs = win.getComputedStyle(el);
    // Already hidden by the template (closed menus etc.): making it visible mid-build would flash it.
    if (cs.visibility === "hidden" || cs.opacity === "0") return;
    if (cs.position === "fixed" || cs.position === "sticky") {
      kept.add(el);
      return;
    }
    const html = el as HTMLElement;
    const rect = el.getBoundingClientRect();
    const sized = rect.width > 1 && rect.height > 1;
    const nodes = texts.get(el);
    let kind: UnitKind | null = null;
    if (nodes && sized && !el.matches("body, main")) kind = "text";
    else if (sized && (el.matches("img, video") || /url\(/.test(cs.backgroundImage))) kind = "media";
    else if (sized && el.matches("svg")) kind = rect.width >= 120 && rect.height >= 120 ? "media" : "box";
    else if (sized && el !== doc.body && !el.matches("main, header, footer") && isUnitBox(cs, rect)) kind = "box";
    if (kind) {
      const parts = kind === "text" ? (nodes ?? []).map((node) => ({ node, full: node.nodeValue ?? "", rest: null, wrap: null })) : [];
      const chars = parts.reduce((sum, part) => sum + part.full.length, 0);
      if (el.matches("img")) (el as HTMLImageElement).loading = "eager";
      units.push({ kind, el: html, start: units.length, span: spanFor(kind, chars), parts, chars, typed: -1, state: 0, prev: { visibility: html.style.visibility, opacity: html.style.opacity } });
    }
    if (el.matches("svg")) return;
    for (const child of el.children) visit(child);
  };
  if (doc.body) visit(doc.body);
  return units;
};

const css = (el: HTMLElement, styles: Record<string, string>) => Object.assign(el.style, styles);

const IMAGE_ICON =
  '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="white" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/></svg>';
const ARROW = (color: string) =>
  `<svg viewBox="0 0 14 16" width="100%" height="100%"><path d="M1 1l11 5.2-4.6 1.2L5.1 14z" fill="${color}" stroke="white" stroke-width="1"/></svg>`;

export type DemoBuild = {
  /** One animation frame; returns false once the build has finished and the page is back at the top. */
  tick: (now: number, status: { percent: number; done: boolean }) => boolean;
  setScale: (scale: number) => void;
  /** Restores the page to its finished state and removes the overlay. */
  destroy: () => void;
};

/** Hides the page's content, then rebuilds it frame by frame. Call after the owner's content has been written into the page. */
export const createDemoBuild = (doc: Document, opts: { keep: Element[]; cursors: BuildCursor[]; scale: number }): DemoBuild => {
  const win = doc.defaultView!;
  const units = collectUnits(doc, opts.keep);
  const total = units.length;
  let scale = opts.scale;
  let front = 0;
  let last = 0;
  let seconds = 0;
  let finished = false;

  for (const unit of units) unit.el.style.visibility = "hidden";
  win.scrollTo(0, 0);

  const layer = doc.createElement("div");
  layer.setAttribute("data-gb-overlay", "");
  layer.setAttribute("aria-hidden", "true");
  css(layer, { position: "absolute", left: "0", top: "0", width: "0", height: "0", zIndex: "2147483647", pointerEvents: "none" });
  doc.documentElement.appendChild(layer);

  const pool = (make: () => HTMLElement) => {
    const items: HTMLElement[] = [];
    return {
      get(i: number) {
        while (items.length <= i) {
          const item = make();
          layer.appendChild(item);
          items.push(item);
        }
        items[i].style.display = "";
        return items[i];
      },
      hideFrom(i: number) {
        for (let j = i; j < items.length; j++) items[j].style.display = "none";
      },
    };
  };
  const boxes = pool(() => {
    const box = doc.createElement("div");
    css(box, { position: "absolute", left: "0", top: "0", boxSizing: "border-box", border: "1px solid #3b82f6" });
    for (const [x, y] of [["0", "0"], ["100%", "0"], ["0", "100%"], ["100%", "100%"]]) {
      const handle = doc.createElement("span");
      css(handle, { position: "absolute", left: x, top: y, width: "var(--gb-h)", height: "var(--gb-h)", transform: "translate(-50%, -50%)", background: "white", border: "1px solid #3b82f6", boxSizing: "border-box" });
      box.appendChild(handle);
    }
    const label = doc.createElement("span");
    css(label, { position: "absolute", left: "50%", top: "100%", transform: "translate(-50%, var(--gb-gap))", background: "#3b82f6", color: "white", font: "500 var(--gb-f) ui-monospace, monospace", lineHeight: "1", padding: "var(--gb-p)", borderRadius: "var(--gb-r)", whiteSpace: "nowrap" });
    box.appendChild(label);
    return box;
  });
  const placeholders = pool(() => {
    const ph = doc.createElement("div");
    css(ph, { position: "absolute", left: "0", top: "0", background: "rgb(148 158 171)", display: "flex", alignItems: "center", justifyContent: "center" });
    const icon = doc.createElement("span");
    css(icon, { display: "block", width: "var(--gb-i)", height: "var(--gb-i)", opacity: "0.9" });
    icon.innerHTML = IMAGE_ICON;
    ph.appendChild(icon);
    return ph;
  });
  const beams = pool(() => {
    const beam = doc.createElement("div");
    css(beam, { position: "absolute", left: "0", top: "0", width: "var(--gb-b)", boxSizing: "border-box", borderTop: "var(--gb-bw) solid", borderBottom: "var(--gb-bw) solid" });
    const stem = doc.createElement("span");
    css(stem, { position: "absolute", left: "50%", top: "0", bottom: "0", width: "var(--gb-bw)", transform: "translateX(-50%)", background: "currentColor" });
    beam.appendChild(stem);
    return beam;
  });
  const cursors = opts.cursors.map((cursor) => {
    const el = doc.createElement("div");
    css(el, { position: "absolute", left: "0", top: "0", display: "flex", alignItems: "flex-start", willChange: "transform" });
    const arrow = doc.createElement("span");
    css(arrow, { display: "block", flex: "none", width: "var(--gb-c)", height: "calc(var(--gb-c) * 1.15)", filter: "drop-shadow(0 1px 1px rgb(0 0 0 / 0.25))" });
    arrow.innerHTML = ARROW(cursor.color);
    el.appendChild(arrow);
    if (cursor.label) {
      const tag = doc.createElement("span");
      tag.textContent = cursor.label;
      css(tag, { marginTop: "calc(var(--gb-c) * 0.9)", background: cursor.color, color: "white", font: "600 var(--gb-f) system-ui, sans-serif", lineHeight: "1", padding: "var(--gb-p)", borderRadius: "var(--gb-r)", whiteSpace: "nowrap" });
      el.appendChild(tag);
    }
    layer.appendChild(el);
    return { el, x: win.innerWidth / 2, y: win.scrollY + win.innerHeight / 2 };
  });

  // Overlay sizes are set in screen pixels; the iframe is scaled down, so divide by the scale.
  const applyScale = () => {
    const px = (n: number) => `${n / scale}px`;
    for (const [name, value] of Object.entries({ "--gb-h": px(5), "--gb-f": px(9), "--gb-p": px(2.5), "--gb-r": px(2), "--gb-gap": px(4), "--gb-i": px(14), "--gb-c": px(13), "--gb-b": px(6), "--gb-bw": px(1.5) }))
      layer.style.setProperty(name, value);
  };
  applyScale();

  // The untyped rest stays in the layout (hidden) so nothing below jumps while text types in.
  const setTyped = (unit: Unit, typed: number) => {
    if (unit.typed === typed) return;
    unit.typed = typed;
    const shows = splitTyped(unit.parts.map((part) => part.full.length), typed);
    unit.parts.forEach((part, i) => {
      if (!part.rest) {
        const parent = part.node.parentElement;
        // In a flex/grid parent a loose span would become its own item (extra gap), so wrap the text first.
        if (parent && /flex|grid/.test(win.getComputedStyle(parent).display)) {
          part.wrap = doc.createElement("span");
          part.node.replaceWith(part.wrap);
          part.wrap.appendChild(part.node);
        }
        part.rest = doc.createElement("span");
        part.rest.style.visibility = "hidden";
        part.node.after(part.rest);
      }
      part.node.nodeValue = part.full.slice(0, shows[i]);
      part.rest.textContent = part.full.slice(shows[i]);
    });
  };

  const settle = (unit: Unit) => {
    for (const part of unit.parts) {
      part.node.nodeValue = part.full;
      part.rest?.remove();
      part.rest = null;
      part.wrap?.replaceWith(part.node);
      part.wrap = null;
    }
    unit.typed = -1;
    unit.el.style.visibility = unit.prev.visibility;
    unit.el.style.opacity = unit.prev.opacity;
  };

  const docRect = (r: DOMRect | { left: number; top: number; width: number; height: number }) => ({ x: r.left, y: r.top + win.scrollY, width: r.width, height: r.height });

  /** Typed part's bounds and the caret point of a text unit. */
  const textGeometry = (unit: Unit) => {
    const current = unit.parts.find((part) => (part.node.nodeValue ?? "").length < part.full.length) ?? unit.parts[unit.parts.length - 1];
    const caretBox = current?.rest?.getClientRects()[0] ?? current?.rest?.getBoundingClientRect();
    const range = doc.createRange();
    range.setStart(unit.parts[0].node, 0);
    range.setEnd(current.node, (current.node.nodeValue ?? "").length);
    const typed = range.getBoundingClientRect();
    const lineHeight = parseFloat(win.getComputedStyle(unit.el).fontSize) * 1.15 || 16;
    const caret = caretBox ? { x: caretBox.left, y: caretBox.top + win.scrollY, h: caretBox.height || lineHeight } : { x: typed.right, y: typed.top + win.scrollY, h: lineHeight };
    const box = typed.width > 0 ? docRect(typed) : { x: caret.x - 2, y: caret.y, width: 4, height: caret.h };
    return { box, caret };
  };

  const finish = () => {
    for (const unit of units) if (unit.state !== 2) settle(unit);
    layer.remove();
    finished = true;
  };

  const tick: DemoBuild["tick"] = (now, status) => {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    seconds += dt;
    const ease = (rate: number) => 1 - Math.exp(-dt * rate);
    if (finished) {
      const y = win.scrollY * (1 - ease(4));
      win.scrollTo(0, y < 1 ? 0 : y);
      return y >= 1;
    }
    front = advanceFront(front, dt, total, status.percent, status.done);

    const active: { unit: Unit; p: number }[] = [];
    for (const unit of units) {
      const p = unitProgress(front, unit.start, unit.span);
      if (p <= 0) continue;
      if (p >= 1) {
        if (unit.state !== 2) {
          settle(unit);
          unit.state = 2;
        }
        continue;
      }
      if (unit.state === 0) unit.state = 1;
      active.push({ unit, p });
    }

    let boxCount = 0;
    let phCount = 0;
    let beamCount = 0;
    const targets = new Map<number, { x: number; y: number }>();
    let anchor: { x: number; y: number } | null = null;
    let scrollTop: number | null = null;
    let scrollBottom: number | null = null;

    for (const { unit, p } of active) {
      let rect: { x: number; y: number; width: number; height: number };
      let point: { x: number; y: number };
      const cursorIndex = unit.start % cursors.length;
      if (unit.kind === "text") {
        unit.el.style.visibility = "visible";
        setTyped(unit, Math.round(unit.chars * p));
        const { box, caret } = textGeometry(unit);
        rect = box;
        point = { x: caret.x + 6 / scale, y: caret.y + caret.h * 0.6 };
        const beam = beams.get(beamCount++);
        css(beam, { color: opts.cursors[cursorIndex]?.color ?? "#3b82f6",transform: `translate(${caret.x - 3 / scale}px, ${caret.y}px)`, height: `${caret.h}px` });
      } else {
        rect = docRect(unit.el.getBoundingClientRect());
        point = { x: rect.x + rect.width, y: rect.y + rect.height };
        if (unit.kind === "media") {
          const phase = mediaPhase(p);
          unit.el.style.visibility = phase.image > 0 ? "visible" : "hidden";
          unit.el.style.opacity = phase.image > 0 && phase.image < 1 ? String(phase.image) : unit.prev.opacity;
          const ph = placeholders.get(phCount++);
          css(ph, { transform: `translate(${rect.x}px, ${rect.y}px)`, width: `${rect.width}px`, height: `${rect.height}px`, opacity: String(phase.placeholder), borderRadius: win.getComputedStyle(unit.el).borderRadius });
        } else {
          unit.el.style.visibility = "visible";
          unit.el.style.opacity = String(Math.min(1, p * 1.6));
        }
      }
      const box = boxes.get(boxCount++);
      css(box, { transform: `translate(${rect.x}px, ${rect.y}px)`, width: `${rect.width}px`, height: `${rect.height}px` });
      (box.lastChild as HTMLElement).textContent = sizeLabel(rect.width, rect.height);
      if (!targets.has(cursorIndex)) targets.set(cursorIndex, point);
      anchor = { x: rect.x + rect.width / 2, y: rect.y + Math.min(rect.height / 2, 200) };
      if (scrollTop === null) {
        scrollTop = rect.y;
        scrollBottom = rect.y + rect.height;
      }
    }
    boxes.hideFrom(boxCount);
    placeholders.hideFrom(phCount);
    beams.hideFrom(beamCount);

    // Cursors with work go to it; the rest drift around the area being built.
    const centre = anchor ?? { x: win.innerWidth / 2, y: win.scrollY + win.innerHeight * 0.45 };
    cursors.forEach((cursor, i) => {
      const goal = targets.get(i) ?? wanderPoint(i, seconds, centre.x, centre.y);
      const k = ease(targets.has(i) ? 9 : 2.5);
      cursor.x += (goal.x - cursor.x) * k;
      cursor.y += (goal.y - cursor.y) * k;
      cursor.el.style.transform = `translate(${cursor.x}px, ${cursor.y}px)`;
    });

    // Follow the oldest element still being built, only scrolling when it leaves the viewport.
    if (scrollTop !== null && scrollBottom !== null) {
      const max = Math.max(0, doc.documentElement.scrollHeight - win.innerHeight);
      const goal = followScroll(win.scrollY, scrollTop, scrollBottom, win.innerHeight, max);
      win.scrollTo(0, win.scrollY + (goal - win.scrollY) * ease(3));
    }

    if (status.done && front >= total + TAIL) finish();
    return true;
  };

  return {
    tick,
    setScale: (next) => {
      scale = next;
      applyScale();
    },
    destroy: () => {
      if (!finished) finish();
    },
  };
};
