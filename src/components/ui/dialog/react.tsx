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

/** `mayClose`: asked before a press outside or Escape closes it (typed text would be lost). */
export function Dialog({ title, onClose, mayClose, className, children }: { title: string; onClose: () => void; mayClose?: () => boolean; className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const leave = useRef(() => {});
  leave.current = () => (!mayClose || mayClose()) && onClose();
  // A list or popover open over the dialog when the press starts: that press closes only it.
  const nested = useRef(false);
  useLayoutEffect(() => {
    const c = createDialog(root.current!, { closeOnClickOutside: false, closeOnEscape: false, onOpenChange: (open) => !open && close.current() });
    c.open();
    const press = () => void (nested.current = !!document.querySelector(':is([data-slot="select-content"], [data-slot="popover-content"])[data-open]'));
    const escape = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && leave.current();
    window.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", escape);
      c.destroy();
    };
  }, []);
  return createPortal(
    <div ref={root} data-slot="dialog">
      <div hidden data-slot="dialog-overlay" onClick={() => !nested.current && leave.current()} className="data-open:animate-in data-open:fade-in-0 fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs" />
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
