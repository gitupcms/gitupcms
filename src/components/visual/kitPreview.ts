/**
 * The site's UI kit (Bejamas UI) in the preview: scripts are off there, so the editor itself makes tabs, accordions,
 * selects, popovers, the phone menu and carousel arrows work, the way the kit's own scripts do.
 */
import { createCollapsible } from "@data-slot/collapsible";
import { createPopover } from "@data-slot/popover";
import { createSelect } from "@data-slot/select";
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

/**
 * An open list or popover is moved to the page's end, and the kit finds its way back to the root by this mark. The kit
 * runs in the editor's window, where the page's elements fail its `instanceof Element` and it looks one parent up: the
 * mark is on the trigger, one below the root. Without it a press inside counts as outside and closes it.
 */
const OWNER = Symbol.for("data-slot.portal-owner");
const keepOpen = (root: HTMLElement, slot: string) => {
  const content = root.querySelector(`[data-slot="${slot}-content"]`);
  const trigger = root.querySelector(`[data-slot="${slot}-trigger"]`);
  return (open: boolean) => void (open && content?.parentElement && Object.assign(content.parentElement, { [OWNER]: trigger }));
};

/** `browse`: as visitors see it. Otherwise closed answers are shown, to be selected and edited. */
export const showKit = (d: Document, browse: boolean) => {
  const bind = (slot: string, create: (root: HTMLElement) => void) => {
    for (const root of all(d, slot)) {
      try {
        create(root);
      } catch {} // Not the kit's markup: left as it is.
    }
  };
  bind("tabs", createTabs);
  bind("collapsible", createCollapsible);
  bind("hamburger-menu", createCollapsible);
  bind("popover", (root) => {
    const popover = createPopover(root, { onOpenChange: keepOpen(root, "popover") });
    if (!browse) popover.close();
  });
  bind("select", (root) => {
    // The scroll lock would lock the editor's own page, not the preview's.
    const select = createSelect(root, { lockScroll: false, onOpenChange: keepOpen(root, "select") });
    if (!browse) select.close();
  });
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
