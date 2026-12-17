/**
 * Drives the real template demo page inside the install preview iframe: finds sections in its
 * live DOM, fades future ones, types the owner's content into real text nodes as the build
 * progresses and reports element rectangles so the selection box and cursors line up with the page.
 */
import { BUILD_CURSORS, cardProgress, cursorVisibleFor, sectionProgress, stageFor, typedText, type BuildStage, type PreviewContent } from "./buildAnimation.ts";

export type DemoContent = PreviewContent;

type Selectors = { cards?: string; brand?: string; address?: string; heroTitle?: string };

/** Small per-template fallback when the semantic lookup can't tell which repeated group is the service cards. */
export const TEMPLATE_SELECTORS: Record<string, Selectors> = {
  "startup-template": { cards: "main article" },
  "dental-clinic-starter": { cards: "#treatments a.block" },
  "repair-services-starter": { cards: "#services li" },
  "astro-tailwind-business-starter": { cards: "#services article" },
};

export type DemoPlan = { brand: string; category: string; description: string; services: string[]; phone: string; email: string; address: string };

const clean = (value?: string) => (value ?? "").replace(/\s+/g, " ").trim();

/** Owner values only; blank means "keep the template's own example copy". */
export const planContent = (content: DemoContent = {}): DemoPlan => ({
  brand: clean(content.brand),
  category: clean(content.category),
  description: clean(content.description),
  services: (content.services ?? []).map(clean).filter(Boolean),
  phone: clean(content.phone),
  email: clean(content.email),
  address: clean(content.address),
});

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const matchCase = (matched: string, value: string) => {
  if (!value) return value;
  if (matched === matched.toUpperCase() && matched !== matched.toLowerCase()) return value.toUpperCase();
  if (matched === matched.toLowerCase() && matched !== matched.toUpperCase()) return value.toLowerCase();
  if (matched[0] === matched[0].toUpperCase()) return value[0].toUpperCase() + value.slice(1);
  return value;
};

/** Replaces every occurrence of the template's example brand in one text string, keeping the match's capitalisation style. */
export const replaceBrandText = (text: string, exampleBrand: string, ownerBrand: string) => {
  const from = clean(exampleBrand);
  const to = clean(ownerBrand);
  if (!from || !to || !text) return text;
  const re = new RegExp(escapeRegExp(from), "gi");
  return text.replace(re, (matched) => matchCase(matched, to));
};

/** Same replacement but the first occurrence is typed out to progress; trailing template copy stays intact. */
export const replaceBrandTyped = (text: string, exampleBrand: string, ownerBrand: string, progress: number) => {
  const from = clean(exampleBrand);
  const to = clean(ownerBrand);
  if (!from || !to || !text) return text;
  const re = new RegExp(escapeRegExp(from), "gi");
  const clamped = Math.min(1, Math.max(0, progress));
  let seen = false;
  return text.replace(re, (matched) => {
    const replacement = matchCase(matched, to);
    if (seen) return replacement;
    seen = true;
    return clamped >= 1 ? replacement : typedText(replacement, clamped);
  });
};

/** Template's example brand: header brand link label/alt/text, else <title>'s first segment. */
export const detectExampleBrand = (doc: Document, template?: string | null) => {
  const label = (value?: string | null) =>
    clean((value ?? "").split(/\s*[,(]\s*/)[0] ?? "");
  const fromBrand = (el: Element): string => {
    const own = label(el.getAttribute("aria-label"));
    if (own) return own;
    const img = el.querySelector("img[alt]");
    const alt = label(img?.getAttribute("alt"));
    if (alt) return alt;
    const text = [...textNodesOf(el)]
      .filter((n) => !n.parentElement?.closest("svg"))
      .map((n) => n.nodeValue ?? "")
      .join(" ");
    return label(text);
  };
  for (const brand of brandNodes(doc, template)) {
    const value = fromBrand(brand);
    if (value) return value;
  }
  for (const brand of brandNodes(doc, template)) {
    const anchor = brand.closest("a") ?? (brand.matches("a") ? brand : null);
    if (anchor && anchor !== brand) {
      const value = fromBrand(anchor);
      if (value) return value;
    }
  }
  const title = label(doc.querySelector("title")?.textContent);
  if (title) return title.split(/\s+[|\u2014\u2013-]\s+/)[0]?.trim() ?? "";
  return "";
};

export type Reveal = { state: "future" | "active" | "complete" | "done"; opacity: number; progress: number };

/** Visibility of one section at the reported percent: future sections stay faint, active/finished ones full. */
export const sectionReveal = (stage: BuildStage, percent: number, done: boolean): Reveal => {
  if (done) return { state: "done", opacity: 1, progress: 1 };
  const progress = sectionProgress(stage, percent);
  if (progress >= 1) return { state: "complete", opacity: 1, progress: 1 };
  if (progress > 0) return { state: "active", opacity: 1, progress };
  return { state: "future", opacity: 0.25, progress: 0 };
};

/** One card in the card group: follows cardProgress, future cards faint. */
export const cardReveal = (index: number, count: number, percent: number, done: boolean): Reveal => {
  if (done) return { state: "done", opacity: 1, progress: 1 };
  const fraction = sectionProgress("cards", percent);
  if (fraction <= 0) return { state: "future", opacity: 0.25, progress: 0 };
  const progress = cardProgress(index, count, fraction);
  if (progress >= 1) return { state: "complete", opacity: 1, progress: 1 };
  if (progress > 0) return { state: "active", opacity: 1, progress };
  return { state: "future", opacity: 0.25, progress: 0 };
};

export const activeCardIndex = (count: number, percent: number) => {
  if (count <= 0) return -1;
  const fraction = sectionProgress("cards", percent);
  for (let i = 0; i < count; i++) if (cardProgress(i, count, fraction) < 1) return i;
  return count - 1;
};

const CURSOR_ANCHOR: Record<string, { fx: number; fy: number }> = {
  ai: { fx: 0.6, fy: 0.42 },
  copy: { fx: 0.3, fy: 0.55 },
  design: { fx: 0.68, fy: 0.38 },
  seo: { fx: 0.2, fy: 0.28 },
};

export const cursorAnchor = (trackId: string) => CURSOR_ANCHOR[trackId] ?? { fx: 0.5, fy: 0.5 };

export type Rect = { x: number; y: number; width: number; height: number };

/** Cursor point inside a target rectangle, in the rectangle's own CSS-pixel space. */
export const cursorPointInRect = (rect: Rect, trackId: string, index = 0) => {
  const anchor = cursorAnchor(trackId);
  const spread = ((index % 3) - 1) * 0.02;
  const x = rect.x + rect.width * Math.min(0.94, Math.max(0.06, anchor.fx + spread));
  const y = rect.y + rect.height * Math.min(0.94, Math.max(0.06, anchor.fy + spread));
  return { x, y };
};

/** Scale a design-pixel rectangle (1280 px-wide frame) into the panel. */
export const scaledRect = (rect: Rect, scale: number) => ({
  left: rect.x * scale,
  top: rect.y * scale,
  width: rect.width * scale,
  height: rect.height * scale,
  label: `${Math.round(rect.width)} × ${Math.round(rect.height)}`,
});

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
export const mailHref = (email: string) => `mailto:${email}`;

const rootHref = (doc: Document) => {
  const link = doc.querySelector('a[href^="/demo/"]')?.getAttribute("href") ?? "";
  const match = link.match(/^\/demo\/[^/]+\//);
  return match?.[0] ?? null;
};

/** First heading's section (the hero), falling back to the first section in main. */
const findHero = (doc: Document, h1: Element | null) => {
  if (h1) {
    const section = h1.closest("section");
    if (section) return section;
    const main = doc.querySelector("main");
    if (main && h1.parentElement) return h1.parentElement;
  }
  return doc.querySelector("main > section") ?? doc.querySelector("main");
};

/** Repeated sibling cards with headings; the template table narrows it, semantics does the rest. */
export const findCards = (doc: Document, template?: string | null) => {
  const selector = template ? TEMPLATE_SELECTORS[template]?.cards : undefined;
  if (selector) {
    const list = [...doc.querySelectorAll(selector)].filter((el) => el.querySelector("h2, h3"));
    if (list.length >= 2) return list;
  }
  const main = doc.querySelector("main") ?? doc.body;
  if (!main) return [];
  let best: { score: number; items: Element[] } = { score: 0, items: [] };
  for (const group of main.querySelectorAll("ul, ol, div, section")) {
    const children = [...group.children];
    if (children.length < 2 || children.length > 24) continue;
    const cards = children.filter((child) => {
      if (child.querySelector("h1")) return false;
      const heading = child.querySelector("h2, h3");
      if (!heading) return false;
      const tag = child.tagName;
      const same = children.filter((c) => c.tagName === tag).length;
      return same >= 2;
    });
    if (cards.length < 2) continue;
    const hasImages = cards.some((card) => card.querySelector("img"));
    const isList = group.matches("ul, ol");
    const isArticle = cards.some((card) => card.matches("article"));
    const headings = cards.map((c) => c.querySelector("h3")).filter(Boolean).length;
    const score = cards.length * 10 + (hasImages ? 4 : 0) + (isList ? 2 : 0) + (isArticle ? 3 : 0) + headings * 2;
    if (score > best.score) best = { score, items: cards };
  }
  return best.items.slice(0, 12);
};

const isInsideNav = (el: Element) => Boolean(el.closest("nav") || el.closest('[data-slot="navigation-menu"]'));

const brandNodes = (doc: Document, template?: string | null) => {
  const selector = template ? TEMPLATE_SELECTORS[template]?.brand : undefined;
  if (selector) {
    const list = [...doc.querySelectorAll(selector)];
    if (list.length) return list;
  }
  const root = rootHref(doc);
  if (!root) return [];
  const found = [...doc.querySelectorAll(`header a[href="${root}"], footer a[href="${root}"]`)].filter(
    (a) => !a.hasAttribute("hreflang") && !isInsideNav(a) && (a.hasAttribute("aria-label") || a.querySelector("img, svg") || (a.textContent ?? "").trim()),
  );
  return found;
};

const contacts = (doc: Document, template?: string | null) => {
  const main = doc.querySelector("main");
  const outsideMain = (el: Element) => !main || !main.contains(el);
  const phones = [...doc.querySelectorAll('a[href^="tel:"]')].filter(outsideMain);
  const emails = [...doc.querySelectorAll('a[href^="mailto:"]')].filter(outsideMain);
  const selector = template ? TEMPLATE_SELECTORS[template]?.address : undefined;
  const configured = selector ? [...doc.querySelectorAll(selector)] : [];
  const addresses = (configured.length
    ? configured
    : [...doc.querySelectorAll("address, a[href*='google.com/maps'], a[href*='maps.google']")].filter(outsideMain)
  ).filter(Boolean);
  return { phones, emails, addresses };
};

export type DemoElements = {
  header: Element | null;
  barRoots: Element[];
  heroRoot: Element | null;
  h1: Element | null;
  heroText: Element | null;
  cards: Element[];
  footer: Element | null;
  brands: Element[];
  phones: Element[];
  emails: Element[];
  addresses: Element[];
};

export const findDemoElements = (doc: Document, template?: string | null): DemoElements => {
  const header = doc.querySelector("header") ?? doc.querySelector("[data-nav]");
  const heroSelector = template ? TEMPLATE_SELECTORS[template]?.heroTitle : undefined;
  const h1 = (heroSelector ? doc.querySelector(heroSelector) : null) ?? doc.querySelector("main h1") ?? doc.querySelector("h1");
  const heroRoot = findHero(doc, h1);
  const heroText = heroRoot && h1 ? [...heroRoot.querySelectorAll("p")].find((p) => !p.contains(h1)) ?? null : null;
  const footer = doc.querySelector("footer");
  const cards = findCards(doc, template);
  const { phones, emails, addresses } = contacts(doc, template);
  const barRoots: Element[] = [];
  if (header) {
    let prev: Element | null = header.previousElementSibling;
    while (prev && !prev.matches("main") && barRoots.length < 3) {
      if (prev.querySelector('a[href^="tel:"], a[href^="mailto:"]')) barRoots.push(prev);
      prev = prev.previousElementSibling;
    }
    barRoots.push(header);
  }
  return { header, barRoots, heroRoot, h1, heroText, cards, footer, brands: brandNodes(doc, template), phones, emails, addresses };
};

// Original text nodes for every element we rewrite, so empty content can restore the template copy.
type StoredText = { primary: Text | null; nodes: { node: Text; value: string }[] };
const originals = new WeakMap<Element, StoredText>();

const textNodesOf = (el: Element) => {
  const walker = el.ownerDocument.createTreeWalker(el, 4);
  const nodes: Text[] = [];
  for (let current = walker.nextNode(); current; current = walker.nextNode()) nodes.push(current as Text);
  return nodes;
};

const storeText = (el: Element): StoredText => {
  const existing = originals.get(el);
  if (existing) return existing;
  const nodes = textNodesOf(el);
  const sorted = [...nodes].sort((a, b) => (b.nodeValue ?? "").trim().length - (a.nodeValue ?? "").trim().length);
  const primary = sorted.find((n) => (n.nodeValue ?? "").trim().length > 0) ?? nodes[0] ?? null;
  const stored: StoredText = { primary, nodes: nodes.map((node) => ({ node, value: node.nodeValue ?? "" })) };
  originals.set(el, stored);
  return stored;
};

/** Writes owner text into the element's real text node (typed when 0 < progress < 1), else restores the template copy. */
export const writeText = (el: Element, value: string, progress = 1, clearOthers = true) => {
  const text = clean(value);
  const stored = storeText(el);
  if (!text) {
    for (const { node, value: original } of stored.nodes) node.nodeValue = original;
    return;
  }
  if (!stored.primary) return;
  if (clearOthers) for (const { node } of stored.nodes) if (node !== stored.primary) node.nodeValue = "";
  const clamped = Math.min(1, Math.max(0, progress));
  stored.primary.nodeValue = clamped >= 1 ? text : typedText(text, clamped);
};

const setOpacity = (el: Element | null, opacity: number) => {
  const style = (el as HTMLElement | null)?.style;
  if (!style) return;
  style.opacity = opacity >= 1 ? "" : String(opacity);
};

const brandTextOriginals = new WeakMap<Text, string>();

const skipBrandReplacement = (node: Text, els: DemoElements, exampleBrand: string) => {
  const parent = node.parentElement;
  if (!parent) return true;
  if (!exampleBrand || parent.closest("script, style, noscript, svg, h1")) return true;
  const skipRoots = [els.heroText, ...els.cards, ...els.brands, ...els.phones, ...els.emails, ...els.addresses];
  return skipRoots.some((root) => root?.contains(node));
};

const replacePageBrand = (doc: Document, els: DemoElements, exampleBrand: string, ownerBrand: string) => {
  const body = doc.body;
  if (!body) return;
  const nodes = textNodesOf(body);
  for (const node of nodes) {
    if (skipBrandReplacement(node, els, exampleBrand)) continue;
    let original = brandTextOriginals.get(node);
    if (original === undefined) {
      original = node.nodeValue ?? "";
      brandTextOriginals.set(node, original);
    }
    if (!ownerBrand) {
      if (node.nodeValue !== original) node.nodeValue = original;
      continue;
    }
    const next = replaceBrandText(original, exampleBrand, ownerBrand);
    if (node.nodeValue !== next) node.nodeValue = next;
  }
};

const heroBrand = (h1: Element, exampleBrand: string, ownerBrand: string, progress: number, active: boolean) => {
  if (!exampleBrand || !ownerBrand) return false;
  const nodes = textNodesOf(h1);
  let matched = false;
  for (const node of nodes) {
    let original = brandTextOriginals.get(node);
    if (original === undefined) {
      original = node.nodeValue ?? "";
      brandTextOriginals.set(node, original);
    }
    if (replaceBrandText(original, exampleBrand, "x") === original) continue;
    matched = true;
    const next = active
      ? replaceBrandTyped(original, exampleBrand, ownerBrand, progress)
      : replaceBrandText(original, exampleBrand, ownerBrand);
    if (node.nodeValue !== next) node.nodeValue = next;
  }
  return matched;
};

const setBrandAttrs = (el: Element, brand: string) => {
  const anchor = el.closest("a") ?? (el.matches("a") ? el : null);
  if (brand) {
    anchor?.setAttribute("aria-label", brand);
    for (const img of el.querySelectorAll("img")) {
      img.setAttribute("alt", brand);
      if (img.parentElement?.matches("a")) img.parentElement.setAttribute("aria-label", brand);
    }
  }
};

export type ApplyInput = { percent: number; step?: string; done: boolean; content: DemoContent; template?: string | null };

/** Mutates the iframe document for one build state. Repeated calls reuse the same nodes (typewriter rewinds/advances safely). */
export const applyDemo = (doc: Document, input: ApplyInput) => {
  const { percent, step, done, template } = input;
  const content = planContent(input.content);
  const els = findDemoElements(doc, template);
  const active: BuildStage | null = done ? null : stageFor(step, percent);
  const typed = (stage: BuildStage) => (done ? 1 : active === stage ? sectionProgress(stage, percent) : 1);

  // Section visibility
  const bar = sectionReveal("bar", percent, done);
  const hero = sectionReveal("hero", percent, done);
  const footer = sectionReveal("footer", percent, done);
  for (const root of els.barRoots) setOpacity(root, bar.opacity);
  setOpacity(els.heroRoot, hero.opacity);
  setOpacity(els.footer, footer.opacity);
  els.cards.forEach((card, index) => setOpacity(card, cardReveal(index, els.cards.length, percent, done).opacity));

  const exampleBrand = detectExampleBrand(doc, template);

  // Example brand mentioned in body copy/footer changes to the owner's name (text nodes only)
  replacePageBrand(doc, els, exampleBrand, content.brand);

  // Brand: logo/brand text in header and footer, plus logo alt/aria labels
  const barP = typed("bar");
  for (const brandEl of els.brands) {
    if (content.brand) {
      setBrandAttrs(brandEl, content.brand);
      if (textNodesOf(brandEl).some((n) => (n.nodeValue ?? "").trim())) writeText(brandEl, content.brand, barP);
    } else {
      writeText(brandEl, "", 1);
    }
  }

  // Hero: description → heading; without a description only the example brand inside h1 types over to the owner's name
  if (content.description) writeText(els.h1 ?? els.heroRoot ?? doc.body, content.description, typed("hero"));
  else if (els.h1) {
    const heroP = done ? 1 : active === "hero" ? sectionProgress("hero", percent) : 1;
    if (!content.brand || !heroBrand(els.h1, exampleBrand, content.brand, heroP, !done)) writeText(els.h1, "", 1);
  }
  if (content.category && els.heroText) writeText(els.heroText, content.category, typed("hero"));
  else if (els.heroText) writeText(els.heroText, "", 1);

  // Service cards: owner services replace headings one by one; extra template cards keep their copy
  els.cards.forEach((card, index) => {
    const heading = card.querySelector("h3, h2");
    if (!heading) return;
    const value = content.services[index];
    const p = done ? 1 : active === "cards" ? cardProgress(index, els.cards.length, sectionProgress("cards", percent)) : 1;
    writeText(heading, value ?? "", value ? p : 1);
  });

  // Contacts in the top bar and footer
  const outsideFooter = (el: Element) => !els.footer || !els.footer.contains(el);
  for (const link of els.phones) {
    if (!content.phone) {
      writeText(link, "", 1);
      continue;
    }
    const p = typed(outsideFooter(link) ? "bar" : "footer");
    writeText(link, content.phone, p, false);
    if (p > 0) link.setAttribute("href", telHref(content.phone));
  }
  for (const link of els.emails) {
    if (!content.email) {
      writeText(link, "", 1);
      continue;
    }
    const p = typed(outsideFooter(link) ? "bar" : "footer");
    writeText(link, content.email, p, false);
    if (p > 0) link.setAttribute("href", mailHref(content.email));
  }
  for (const address of els.addresses) {
    const inFooter = els.footer?.contains(address) ?? false;
    if (content.address) writeText(address, content.address, typed(inFooter ? "footer" : "bar"), address.matches("address"));
    else writeText(address, "", 1);
  }
};

const firstImage = (root: Element | null) => root?.querySelector("img") ?? null;

const visibleRect = (el: Element | null): Rect | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return { x: r.left, y: r.top, width: r.width, height: r.height };
};

const firstVisible = (...els: (Element | null | undefined)[]) => els.find((el) => visibleRect(el ?? null) != null) ?? null;

export type DemoMeasurements = {
  selected: { rect: Rect; size: string } | null;
  cursors: { id: string; labelKey: string; color: string; rect: Rect; index: number }[];
};

/** Element rectangles in iframe CSS pixels for the parent's selection box and cursors; null when finished. */
export const measureDemo = (doc: Document, input: { percent: number; step?: string; done: boolean; template?: string | null }): DemoMeasurements => {
  const { percent, step, done, template } = input;
  if (done) return { selected: null, cursors: [] };
  const els = findDemoElements(doc, template);
  const stage = stageFor(step, percent);
  const cardIndex = activeCardIndex(els.cards.length, percent);
  const activeCard = els.cards[cardIndex] ?? null;
  const activeHeading = activeCard?.querySelector("h3, h2") ?? null;
  const brand = firstVisible(...els.brands);
  const footerBrand = firstVisible(...els.brands.filter((b) => els.footer?.contains(b)));

  const targets: Record<string, Element | null> = {
    ai: stage === "bar" ? firstVisible(brand, els.header) : stage === "hero" ? firstVisible(els.heroRoot) : stage === "cards" ? firstVisible(activeCard) : firstVisible(els.footer),
    copy:
      stage === "bar"
        ? firstVisible(brand, els.header)
        : stage === "hero"
          ? firstVisible(els.h1)
          : stage === "cards"
            ? firstVisible(activeHeading, activeCard)
            : firstVisible(footerBrand, ...els.addresses, els.footer),
    design: stage === "hero" ? firstVisible(firstImage(els.heroRoot), els.heroRoot) : stage === "cards" ? firstVisible(firstImage(activeCard), activeCard) : firstVisible(firstImage(els.heroRoot), els.h1),
    seo: stage === "bar" ? firstVisible(brand, els.header) : stage === "hero" ? firstVisible(els.h1) : stage === "cards" ? firstVisible(activeHeading, activeCard) : firstVisible(els.h1),
  };

  const selectedEl =
    stage === "bar"
      ? firstVisible(brand, els.header)
      : stage === "hero"
        ? firstVisible(els.h1, els.heroRoot)
        : stage === "cards"
          ? firstVisible(activeCard)
          : firstVisible(els.footer, ...els.addresses);
  const selected = visibleRect(selectedEl);

  const cursors = BUILD_CURSORS.filter((track) => cursorVisibleFor(track, stage))
    .map((track, index) => {
      const rect = visibleRect(targets[track.id] ?? selectedEl);
      return rect ? { id: track.id, labelKey: track.labelKey, color: track.color, rect, index } : null;
    })
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  return {
    selected: selected ? { rect: selected, size: `${Math.round(selected.width)} × ${Math.round(selected.height)}` } : null,
    cursors,
  };
};

/** Scrolls the iframe so the current section (or card) is in view; returns the element focused. */
export const focusElement = (doc: Document, input: { percent: number; step?: string; done: boolean; template?: string | null }) => {
  const els = findDemoElements(doc, input.template);
  const win = doc.defaultView;
  if (input.done) {
    win?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    return null;
  }
  const stage = stageFor(input.step, input.percent);
  const cardIndex = activeCardIndex(els.cards.length, input.percent);
  const brand = firstVisible(...els.brands);
  const el =
    stage === "bar"
      ? firstVisible(brand, els.header?.firstElementChild, els.header)
      : stage === "hero"
        ? firstVisible(els.h1?.closest("section"), els.heroRoot, els.h1)
        : stage === "cards"
          ? firstVisible(els.cards[cardIndex], els.cards[0])
          : firstVisible(els.footer, ...els.addresses);
  if (el && win) {
    const top = el.getBoundingClientRect().top + win.scrollY;
    win.scrollTo({ top: Math.max(0, top - 16), behavior: "instant" as ScrollBehavior });
  }
  return el ?? null;
};
