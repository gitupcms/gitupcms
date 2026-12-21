/**
 * The Bejamas Collapsible for React islands: same markup as the .astro parts, driven by the same
 * @data-slot/collapsible controller. The root needs a trigger and a content; a button elsewhere can set `open` too.
 */
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createCollapsible, type CollapsibleController } from "@data-slot/collapsible";
import { cn } from "@/lib/utils";

type RootProps = ComponentProps<"div"> & { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void };

export function Collapsible({ open, defaultOpen = false, onOpenChange, className, ...rest }: RootProps) {
  const root = useRef<HTMLDivElement>(null);
  const controller = useRef<CollapsibleController | null>(null);
  const change = useRef(onOpenChange);
  change.current = onOpenChange;
  const [initial] = useState(open ?? defaultOpen);

  useLayoutEffect(() => {
    const c = createCollapsible(root.current!, { defaultOpen: initial, onOpenChange: (next) => change.current?.(next) });
    controller.current = c;
    return () => c.destroy();
  }, [initial]);

  useLayoutEffect(() => {
    if (open === undefined || controller.current?.isOpen === open) return;
    if (open) controller.current?.open();
    else controller.current?.close();
  }, [open]);

  return <div {...rest} ref={root} data-slot="collapsible" className={cn("group/collapsible", className)} />;
}

export function CollapsibleTrigger({ className, ...rest }: ComponentProps<"button">) {
  return <button type="button" {...rest} data-slot="collapsible-trigger" className={cn("", className)} />;
}

const animations = {
  none: "",
  slide: "h-(--collapsible-panel-height) transition-[height] duration-200 ease-out starting:h-0 motion-reduce:transition-none",
  /** A side panel: opens sideways. Its child needs a fixed width. */
  side: "w-(--collapsible-panel-width) transition-[width] duration-200 ease-out starting:w-0 motion-reduce:transition-none",
};

export function CollapsibleContent({ animation = "none", className, ...rest }: ComponentProps<"div"> & { animation?: keyof typeof animations }) {
  return <div {...rest} data-slot="collapsible-content" className={cn("overflow-hidden", animations[animation], className)} />;
}
