/**
 * The Bejamas Dialog for React islands: same classes as the .astro parts, driven by the same @data-slot/dialog
 * controller. Render it while it is open. React moves it to the body itself, or its events would be lost there.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createDialog } from "@data-slot/dialog";
import { X } from "lucide-react";
import { t } from "@/lib/i18n-react";
import { cn } from "@/lib/utils";

/** Has fields to fill in: a press outside doesn't close it. */
export function Dialog({ title, onClose, className, children }: { title: string; onClose: () => void; className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const c = createDialog(root.current!, { closeOnClickOutside: false, onOpenChange: (open) => !open && close.current() });
    c.open();
    return () => c.destroy();
  }, []);
  return createPortal(
    <div ref={root} data-slot="dialog">
      <div hidden data-slot="dialog-overlay" className="data-open:animate-in data-open:fade-in-0 fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs" />
      <div
        hidden
        data-slot="dialog-content"
        className={cn(
          "bg-background data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 ring-foreground/10 fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto rounded-xl p-6 text-sm ring-1 duration-100 outline-none sm:max-w-md",
          className,
        )}
      >
        <h2 data-slot="dialog-title" className="pr-8 text-base leading-none font-medium">
          {title}
        </h2>
        {children}
        <button type="button" data-slot="dialog-close" aria-label={t("common.close")} className="hover:bg-muted absolute top-4 right-4 inline-flex size-7 items-center justify-center rounded-md [&_svg]:size-4">
          <X />
        </button>
      </div>
    </div>,
    document.body,
  );
}
