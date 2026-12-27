/**
 * The Bejamas Popover for React islands: same classes as the .astro part, driven by the same @data-slot/popover
 * controller. The controller moves the content to the body, out of React's reach, so the children are a portal into it.
 */
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createPopover, type PopoverController } from "@data-slot/popover";
import { cn } from "@/lib/utils";

type Props = { trigger: ComponentProps<"button">; className?: string; contentClassName?: string; label: string; onOpen?: () => void; children: (close: () => void) => ReactNode };

export function Popover({ trigger, className, contentClassName, label, onOpen, children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const controller = useRef<PopoverController | null>(null);
  const opened = useRef(onOpen);
  opened.current = onOpen;
  useEffect(() => {
    const c = createPopover(root.current!, { onOpenChange: (open) => open && opened.current?.() });
    controller.current = c;
    // Escape closes this only: a Dialog around it has its own listener on the document.
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !c.isOpen) return;
      e.stopPropagation();
      c.close();
    };
    const parts = [root.current!, root.current!.querySelector<HTMLElement>('[data-slot="popover-content"]')!];
    parts.forEach((el) => el.addEventListener("keydown", escape));
    return () => {
      parts.forEach((el) => el.removeEventListener("keydown", escape));
      c.destroy();
    };
  }, []);
  return (
    <div ref={root} data-slot="popover" className={className}>
      <button type="button" {...trigger} data-slot="popover-trigger" />
      <div
        ref={setContent}
        hidden
        data-slot="popover-content"
        role="dialog"
        aria-label={label}
        data-align="start"
        className={cn("bg-popover text-popover-foreground data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-open:zoom-in-95 ring-foreground/10 z-50 w-72 origin-(--transform-origin) rounded-lg p-2.5 text-sm shadow-md ring-1 outline-hidden duration-100", contentClassName)}
      >
        {content && createPortal(children(() => controller.current?.close()), content)}
      </div>
    </div>
  );
}
