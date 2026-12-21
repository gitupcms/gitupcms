import { isEditableLeaf } from "./state.ts";

type Ctx = { pending: { addEdit(edit: { page: string; from: string; to: string }): number } };

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const lines = (text: string) => text.split("\n").map(norm).filter(Boolean).join("\n");
const textOf = (el: Element): string =>
  [...el.childNodes]
    .map((n) => (n.nodeType === 3 ? (n.textContent ?? "").replace(/\s+/g, " ") : n.nodeName === "BR" ? "\n" : ""))
    .join("");
const childKinds = (el: Element) =>
  [...el.childNodes].map((n) => (n.nodeType === 3 ? "text" : n.nodeName === "BR" ? "br" : "other"));

const STYLE_ID = "gitupcms-inline-style";
const STYLE = `
[data-gitupcms-editable] { outline: none; }
html.gitupcms-editing [data-gitupcms-editable]:hover,
html.gitupcms-editing [data-gitupcms-editable]:focus { outline: 1px solid #dd641e; outline-offset: 2px; cursor: text; }
html.gitupcms-editing [data-gitupcms-edited] { background: color-mix(in oklab, #dd641e 8%, transparent); }
`;

/** Inline text editing outside the blog body: turns text leaves contentEditable while Edit is on. */
export const initInline = (ctx: Ctx) => {
  let editing = false;
  const active = new Map<HTMLElement, { original: string; onBlur: (event: FocusEvent) => void }>();

  const ensureStyle = () => {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLE;
    document.head.appendChild(style);
  };

  const onClick = (event: MouseEvent) => {
    if (!editing) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest("a[href]")) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const activate = () => {
    ensureStyle();
    const candidates = [...document.body.querySelectorAll("*")];
    for (const node of candidates) {
      if (!(node instanceof HTMLElement)) continue;
      if (active.has(node)) continue;
      if (node.closest("[data-gitupcms-body]")) continue;
      if (node.closest("#gitupcms-edit-bar")) continue;
      if (node.isContentEditable) continue;
      if (!isEditableLeaf(node.tagName, childKinds(node))) continue;
      const original = lines(textOf(node));
      if (!original) continue;
      const onBlur = () => {
        const to = lines(textOf(node));
        if (to === original) node.removeAttribute("data-gitupcms-edited");
        else node.setAttribute("data-gitupcms-edited", "");
        ctx.pending.addEdit({ page: location.pathname, from: original, to });
      };
      node.setAttribute("data-gitupcms-editable", "");
      node.setAttribute("contenteditable", "plaintext-only");
      node.addEventListener("blur", onBlur);
      active.set(node, { original, onBlur });
    }
    document.addEventListener("click", onClick, true);
  };

  const release = (node: HTMLElement) => {
    const entry = active.get(node);
    if (!entry) return;
    node.removeEventListener("blur", entry.onBlur);
    node.removeAttribute("contenteditable");
    node.removeAttribute("data-gitupcms-editable");
    node.removeAttribute("data-gitupcms-edited");
    active.delete(node);
  };

  const deactivate = () => {
    document.removeEventListener("click", onClick, true);
    for (const node of [...active.keys()]) release(node);
    active.clear();
  };

  window.addEventListener("gitupcms:body-claimed", (event) => {
    const el = (event as CustomEvent).detail?.el;
    if (!(el instanceof Element)) return;
    for (const node of [...active.keys()]) {
      if (el === node || el.contains(node)) release(node);
    }
  });

  window.addEventListener("gitupcms:edit-mode", (event) => {
    const on = Boolean((event as CustomEvent).detail?.on);
    if (on === editing) return;
    editing = on;
    if (on) activate();
    else deactivate();
  });
};
