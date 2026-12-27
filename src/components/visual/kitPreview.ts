/**
 * The site's UI kit (Bejamas UI) in the preview: scripts are off there, so the editor itself makes tabs, accordions and
 * carousel arrows work, the way the kit's own scripts do.
 */
import { createTabs } from "@data-slot/tabs";

const all = (root: ParentNode, slot: string) => [...root.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)];

const setOpen = (item: Element, open: boolean) => {
  const content = item.querySelector<HTMLElement>('[data-slot="accordion-content"]');
  if (!content) return;
  item.setAttribute("data-state", open ? "open" : "closed");
  content.style.maxHeight = open ? `${content.scrollHeight}px` : "0px";
  item.querySelector('[data-slot="accordion-trigger"]')?.setAttribute("aria-expanded", String(open));
  const icon = item.querySelector<HTMLElement>('[data-slot="accordion-icon"]');
  if (icon) icon.style.transform = `rotate(${open ? 180 : 0}deg)`;
};

/** `browse`: as visitors see it. Otherwise closed answers are shown, to be selected and edited. */
export const showKit = (d: Document, browse: boolean) => {
  for (const root of all(d, "tabs")) {
    try {
      createTabs(root);
    } catch {} // Not the kit's markup: left as it is.
  }
  for (const item of all(d, "accordion-item")) {
    if (browse) setOpen(item, item.getAttribute("data-state") === "open");
    else for (const c of all(item, "accordion-content")) c.style.maxHeight = "";
  }
};

/** A click in the page, in Preview: true when a kit component took it. */
export const clickKit = (target: Element): boolean => {
  const trigger = target.closest('[data-slot="accordion-trigger"]');
  const item = trigger?.closest('[data-slot="accordion-item"]');
  if (item) {
    const open = item.getAttribute("data-state") !== "open";
    const group = item.closest('[data-slot="accordion"]');
    if (open && group?.getAttribute("data-type") === "single") all(group, "accordion-item").forEach((i) => i !== item && setOpen(i, false));
    setOpen(item, open);
    return true;
  }
  const arrow = target.closest('[data-slot="carousel-prev"], [data-slot="carousel-next"]');
  const rail = arrow?.closest('[data-slot="carousel-root"]')?.querySelector<HTMLElement>('[data-slot="carousel"]');
  if (!rail) return false;
  const vertical = rail.dataset.axis === "y";
  const slide = rail.querySelector<HTMLElement>('[data-slot="carousel-slide"]');
  const step = (slide ? (vertical ? slide.offsetHeight : slide.offsetWidth) : rail.clientWidth) * (arrow!.getAttribute("data-slot") === "carousel-prev" ? -1 : 1);
  rail.scrollBy({ [vertical ? "top" : "left"]: step, behavior: "smooth" });
  return true;
};
