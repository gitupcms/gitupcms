import { test } from "node:test";
import assert from "node:assert/strict";
import { TEMPLATE_SELECTORS, activeCardIndex, applyDemo, cardReveal, mailHref, planContent, replaceBrandText, replaceBrandTyped, sectionReveal, telHref } from "./demoAnimate.ts";

test("future sections stay faint, active and completed ones are visible", () => {
  assert.deepEqual(sectionReveal("bar", 2, false), { state: "future", opacity: 0.25, progress: 0 });
  assert.equal(sectionReveal("bar", 8, false).state, "active");
  assert.equal(sectionReveal("bar", 8, false).opacity, 1);
  assert.deepEqual(sectionReveal("hero", 50, false), { state: "complete", opacity: 1, progress: 1 });
  assert.deepEqual(sectionReveal("footer", 91, false), { state: "future", opacity: 0.25, progress: 0 });
  assert.equal(sectionReveal("footer", 100, false).state, "complete");
  for (const stage of ["bar", "hero", "cards", "footer"] as const) {
    assert.deepEqual(sectionReveal(stage, 0, true), { state: "done", opacity: 1, progress: 1 });
  }
});

test("cards reveal one after another and stay faint before the card stage", () => {
  assert.equal(cardReveal(0, 3, 45, false).opacity, 0.25);
  assert.equal(cardReveal(0, 3, 50, false).opacity, 0.25);
  const first = cardReveal(0, 3, 60, false);
  assert.ok(first.progress > 0 && first.opacity === 1);
  assert.equal(cardReveal(2, 3, 60, false).state, "future");
  assert.equal(cardReveal(1, 3, 90, false).state, "complete");
  assert.equal(cardReveal(2, 3, 100, true).opacity, 1);
  assert.equal(activeCardIndex(3, 50), 0);
  assert.equal(activeCardIndex(3, 70), 1);
  assert.equal(activeCardIndex(3, 90), 2);
  assert.equal(activeCardIndex(3, 100), 2);
  assert.equal(activeCardIndex(0, 50), -1);
});

test("owner content plan cleans blanks so missing values keep template copy", () => {
  const plan = planContent({ brand: "  Meridian  ", description: " Fix leaks ", services: [" Plumbing ", "", "Heating"], phone: "", email: " hello@x.test ", address: " 1 Road ", locales: ["en"] });
  assert.deepEqual(plan, { brand: "Meridian", category: "", description: "Fix leaks", services: ["Plumbing", "Heating"], phone: "", email: "hello@x.test", address: "1 Road" });
  assert.deepEqual(planContent(), { brand: "", category: "", description: "", services: [], phone: "", email: "", address: "" });
  assert.equal(telHref("+90 531 916 77 91"), "tel:+905319167791");
  assert.equal(telHref("(020) 7946-0958"), "tel:02079460958");
  assert.equal(mailHref("hello@x.test"), "mailto:hello@x.test");
});

test("every template has a card selector", () => {
  assert.deepEqual(TEMPLATE_SELECTORS["dental-clinic-starter"], { cards: "#treatments a.block" });
  assert.ok(TEMPLATE_SELECTORS["startup-template"].cards);
  assert.ok(TEMPLATE_SELECTORS["repair-services-starter"].cards);
  assert.ok(TEMPLATE_SELECTORS["astro-tailwind-business-starter"].cards);
});

test("example brand inside template copy is replaced keeping capitalisation", () => {
  assert.equal(replaceBrandText("Meridian Plumbers. Built for London.", "Meridian Plumbers", "Ada Su"), "Ada Su. Built for London.");
  assert.equal(replaceBrandText("MERIDIAN PLUMBERS Limited", "Meridian Plumbers", "Ada Su"), "ADA SU Limited");
  assert.equal(replaceBrandText("meridian plumbers — home", "Meridian Plumbers", "Ada Su"), "ada su — home");
  assert.equal(replaceBrandText("Meridian Plumbers & Meridian Plumbers", "Meridian Plumbers", "Ada Su"), "Ada Su & Ada Su");
  assert.equal(replaceBrandText("No brand here", "", "Ada Su"), "No brand here");
  assert.equal(replaceBrandText("No brand here", "Meridian Plumbers", ""), "No brand here");
  assert.equal(replaceBrandTyped("Meridian Plumbers. Built for London.", "Meridian Plumbers", "Ada Su", 0.5).startsWith("Ada"), true);
  assert.equal(replaceBrandTyped("Meridian Plumbers. Built for London.", "Meridian Plumbers", "Ada Su", 0.5).endsWith(". Built for London."), true);
  assert.equal(replaceBrandTyped("Meridian Plumbers. Built for London.", "Meridian Plumbers", "Ada Su", 1), "Ada Su. Built for London.");
});

type FakeTxt = { nodeType: 3; nodeValue: string; parentElement: FakeEl | null };
type FakeEl = {
  nodeType: 1;
  tagName: string;
  nodes: (FakeEl | FakeTxt)[];
  parentElement: FakeEl | null;
  ownerDocument: FakeDoc;
  style: Record<string, string>;
  attrs: Record<string, string>;
  readonly children: FakeEl[];
  readonly previousElementSibling: FakeEl | null;
  readonly textContent: string;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  hasAttribute(name: string): boolean;
  matches(selector: string): boolean;
  closest(selector: string): FakeEl | null;
  contains(node: FakeEl | FakeTxt): boolean;
  querySelector(selector: string): FakeEl | null;
  querySelectorAll(selector: string): FakeEl[];
};
type FakeDoc = {
  body: FakeEl;
  createTreeWalker(root: FakeEl, what: number): { nextNode(): FakeTxt | null };
  querySelector(selector: string): FakeEl | null;
  querySelectorAll(selector: string): FakeEl[];
};

const matchCompound = (el: FakeEl, part: string) => {
  const tag = part.match(/^[a-zA-Z0-9*-]+/)?.[0];
  if (tag && tag !== "*" && el.tagName !== tag.toUpperCase()) return false;
  const rest = tag ? part.slice(tag.length) : part;
  const attrRe = /\[([^\]=^*]+)(?:(\^?=|\*=)"([^"]*)")?\]/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(rest))) {
    const [, name, op, value] = m;
    const actual = el.getAttribute(name!);
    if (!op) {
      if (actual === null) return false;
    } else if (op === "=") {
      if (actual !== value) return false;
    } else if (op === "^=") {
      if (!(actual ?? "").startsWith(value!)) return false;
    } else if (op === "*=") {
      if (!(actual ?? "").includes(value!)) return false;
    }
  }
  for (const [, kind, name] of rest.matchAll(/([.#])([a-zA-Z0-9_-]+)/g)) {
    if (kind === "#" && el.getAttribute("id") !== name) return false;
    if (kind === "." && !(el.getAttribute("class") ?? "").split(/\s+/).includes(name!)) return false;
  }
  return true;
};

const matchesSelector = (el: FakeEl, selector: string) =>
  selector.split(",").some((one) => {
    const tokens = one.trim().match(/[^\s>]+|>/g) ?? [];
    if (!tokens.length || tokens[tokens.length - 1] === ">") return false;
    let idx = tokens.length - 1;
    if (!matchCompound(el, tokens[idx]!)) return false;
    let current: FakeEl | null = el;
    while (idx > 0) {
      const direct = tokens[idx - 1] === ">";
      if (direct) {
        idx -= 2;
        current = current?.parentElement ?? null;
        if (!current || !matchCompound(current, tokens[idx]!)) return false;
      } else {
        idx -= 1;
        let parent: FakeEl | null = current?.parentElement ?? null;
        while (parent && !matchCompound(parent, tokens[idx]!)) parent = parent.parentElement;
        if (!parent) return false;
        current = parent;
      }
    }
    return true;
  });

const textOf = (node: FakeEl | FakeTxt): string => (node.nodeType === 3 ? node.nodeValue : node.nodes.map(textOf).join(""));

const makeDoc = () => {
  const doc = {} as FakeDoc;
  const makeEl = (tag: string, attrs: Record<string, string> = {}, ...nodes: (FakeEl | FakeTxt | string)[]): FakeEl => {
    const el: FakeEl = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      nodes: [],
      parentElement: null,
      ownerDocument: doc,
      style: {},
      attrs: { ...attrs },
      get children() { return this.nodes.filter((n): n is FakeEl => n.nodeType === 1); },
      get previousElementSibling() {
        const siblings = this.parentElement?.children ?? [];
        const i = siblings.indexOf(this);
        return i > 0 ? siblings[i - 1]! : null;
      },
      get textContent() { return this.nodes.map(textOf).join(""); },
      getAttribute(name) { return name in this.attrs ? this.attrs[name]! : null; },
      setAttribute(name, value) { this.attrs[name] = value; },
      hasAttribute(name) { return name in this.attrs; },
      matches(selector) { return matchesSelector(this, selector); },
      closest(selector) {
        let cur: FakeEl | null = this;
        while (cur && !cur.matches(selector)) cur = cur.parentElement;
        return cur;
      },
      contains(node) {
        let cur: FakeEl | null = node.nodeType === 3 ? node.parentElement : node;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      querySelectorAll(selector) {
        const all: FakeEl[] = [];
        const walk = (parent: FakeEl) => {
          for (const child of parent.children) {
            if (child.matches(selector)) all.push(child);
            walk(child);
          }
        };
        walk(this);
        return all;
      },
      querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
    };
    for (const node of nodes) {
      if (typeof node === "string") el.nodes.push({ nodeType: 3, nodeValue: node, parentElement: el });
      else {
        node.parentElement = el;
        el.nodes.push(node);
      }
    }
    return el;
  };
  const h = makeEl;
  const body = h(
    "body",
    {},
    h("header", {}, h("a", { href: "/demo/repair-services/" }, h("span", {}, "PortaTech"))),
    h("main", {},
      h("section", {}, h("h1", {}, "PortaTech laptop repair"), h("p", {}, "Same-day service")),
      h("section", {}, h("ul", { id: "services" },
        h("li", {}, h("h3", {}, "Screen replacement")),
        h("li", {}, h("h3", {}, "Battery replacement")),
      )),
    ),
  );
  doc.body = body;
  doc.querySelector = (selector) => body.querySelector(selector);
  doc.querySelectorAll = (selector) => body.querySelectorAll(selector);
  doc.createTreeWalker = (root) => {
    const texts: FakeTxt[] = [];
    const walk = (el: FakeEl) => {
      for (const node of el.nodes) {
        if (node.nodeType === 3) texts.push(node);
        else walk(node);
      }
    };
    walk(root);
    let i = 0;
    return { nextNode: () => texts[i++] ?? null };
  };
  return doc;
};

test("hero keeps the template heading, drops the raw description and swaps only the example brand", () => {
  const doc = makeDoc();
  const description = "PortaTech fixes slow, cracked and dead laptops fast, with clear pricing and same-day service.";
  applyDemo(doc as unknown as Document, {
    percent: 100,
    done: true,
    content: { brand: "Ada Teknik", description },
    template: "repair-services-starter",
  });
  const h1 = doc.querySelector("h1")!;
  assert.equal(h1.textContent, "Ada Teknik laptop repair");
  const text = doc.body.textContent;
  assert.equal(text.includes("fixes slow, cracked and dead laptops"), false);
  assert.equal(text.includes("Same-day service"), true);
});
