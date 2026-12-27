import { useRef, useState, type KeyboardEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { button, inputClass } from "@/components/ui/island";
import { Popover } from "@/components/ui/popover/react";
import { t } from "@/lib/i18n-react";
import { addDays, addMonths, monthOf, today } from "@/lib/taskboard";
import { date } from "./shared";

/** A day picked from a small month, in the admin's language ("YYYY-MM-DD", empty for none). */
export default function DateField({ value, onChange, label, disabled }: { value: string; onChange: (day: string) => void; label: string; disabled?: boolean }) {
  const now = today();
  // The day the arrow keys are on; its month is the one shown.
  const [day, setDay] = useState(value || now);
  const grid = useRef<HTMLDivElement>(null);
  const days = monthOf(day);
  const go = (next: string) => {
    setDay(next);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus());
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step) e.preventDefault(), go(addDays(day, step));
    else if (e.key === "PageUp" || e.key === "PageDown") e.preventDefault(), go(addMonths(day, e.key === "PageUp" ? -1 : 1));
  };
  return (
    <Popover
      label={label}
      onOpen={() => setDay(value || now)}
      contentClassName="w-auto"
      trigger={{
        disabled,
        "aria-label": value ? `${label}: ${date(value, { dateStyle: "long" })}` : label,
        className: `${inputClass} flex h-9 items-center justify-between gap-2 text-left`,
        children: (
          <>
            <span className={value ? "" : "text-muted-foreground"}>{value ? date(value, { day: "numeric", month: "long", year: "numeric" }) : t("tasks.pickDate")}</span>
            <CalendarDays className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          </>
        ),
      }}
    >
      {(close) => {
        const choose = (next: string) => (onChange(next), close());
        return (
          <div className="flex flex-col gap-2">
            <div className="flex items-center">
              <button type="button" className={button("ghost", "icon")} aria-label={t("tasks.earlier")} onClick={() => setDay(addMonths(day, -1))}>
                <ChevronLeft />
              </button>
              <span aria-live="polite" className="flex-1 text-center font-medium first-letter:uppercase">
                {date(day, { month: "long", year: "numeric" })}
              </span>
              <button type="button" className={button("ghost", "icon")} aria-label={t("tasks.later")} onClick={() => setDay(addMonths(day, 1))}>
                <ChevronRight />
              </button>
            </div>
            <div ref={grid} className="grid grid-cols-7 gap-0.5" onKeyDown={onKeyDown}>
              {days.slice(0, 7).map((d) => (
                <span key={d} aria-hidden="true" className="text-muted-foreground flex size-8 items-center justify-center text-xs">
                  {date(d, { weekday: "short" })}
                </span>
              ))}
              {days.map((d) => (
                <button
                  key={d}
                  type="button"
                  data-date={d}
                  tabIndex={d === day ? 0 : -1}
                  aria-label={date(d, { dateStyle: "full" })}
                  aria-pressed={d === value}
                  aria-current={d === now ? "date" : undefined}
                  onClick={() => choose(d)}
                  className={`hover:bg-accent focus-visible:ring-ring/50 aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-[current=date]:ring-foreground/30 size-8 rounded-md tabular-nums outline-none focus-visible:ring-3 aria-[current=date]:ring-1 ${d.slice(0, 7) === day.slice(0, 7) ? "" : "text-muted-foreground/60"}`}
                >
                  {Number(d.slice(8))}
                </button>
              ))}
            </div>
            <div className="flex justify-between border-t pt-2">
              <button type="button" className={button("ghost", "sm")} disabled={!value} onClick={() => choose("")}>
                {t("tasks.clearDate")}
              </button>
              <button type="button" className={button("ghost", "sm")} onClick={() => choose(now)}>
                {t("tasks.today")}
              </button>
            </div>
          </div>
        );
      }}
    </Popover>
  );
}
