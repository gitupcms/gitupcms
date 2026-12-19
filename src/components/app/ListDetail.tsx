/**
 * The list + detail screen shared by Media and Pages: a left panel (header, search, tabs, count, rows,
 * pagination) and a detail area. Islands compose the pieces; each keeps its own state.
 */
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Select } from "@/components/ui/select/react";
import { button } from "@/components/ui/island";
import { t } from "@/lib/i18n-react";

export const PAGE_SIZES = [10, 20, 50, 100];

/** Page `page` (1-based, clamped) of `items`. */
export const paginate = <T,>(items: T[], page: number, pageSize: number) => {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  return { pageCount, current, visible: items.slice((current - 1) * pageSize, current * pageSize) };
};

export function ListDetail({ list, children, className = "" }: { list: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`grid gap-4 lg:h-[calc(100dvh-6.5rem)] lg:grid-cols-[300px_minmax(0,1fr)] ${className}`}>
      <aside className="bg-card flex min-h-0 flex-col overflow-hidden rounded-xl border">{list}</aside>
      {children}
    </div>
  );
}

export function ListHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
      <div className="grid gap-0.5">
        <h1 className="text-base font-semibold">{title}</h1>
        {subtitle && <p className="text-muted-foreground text-[11px]">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-1">{actions}</div>}
    </div>
  );
}

export function ListSearch({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative border-b">
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2" />
      <input aria-label={label} placeholder={`${label}...`} className="h-12 w-full bg-transparent pr-4 pl-11 text-sm outline-none" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** Tab chips; `extra` sits at the end of the row, `children` below it (filters). */
export function ListTabs({ tabs, value, onChange, extra, children }: { tabs: { id: string; label: ReactNode }[]; value: string; onChange: (id: string) => void; extra?: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid gap-3 border-b p-3">
      <div className="flex items-center gap-0.5 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={value === t.id}
            onClick={() => onChange(t.id)}
            className={`shrink-0 rounded-md px-1.5 py-1 text-[11px] ${value === t.id ? "bg-muted text-foreground font-medium" : "text-muted-foreground hover:bg-muted/60"}`}
          >
            {t.label}
          </button>
        ))}
        {extra}
      </div>
      {children}
    </div>
  );
}

export function ListCount({ count }: { count: number }) {
  return <p className="text-muted-foreground border-b px-3 py-2 text-xs">{t(count === 1 ? "list.item" : "list.items", { n: count })}</p>;
}

export function ListBody({ empty, children }: { empty?: ReactNode; children: ReactNode }) {
  return <div className="min-h-48 flex-1 overflow-x-hidden overflow-y-auto p-2">{empty ? <p className="text-muted-foreground px-4 py-8 text-center text-xs">{empty}</p> : children}</div>;
}

export function ListRow({ selected, onClick, media, title, subtitle }: { selected: boolean; onClick: () => void; media: ReactNode; title: ReactNode; subtitle: ReactNode }) {
  return (
    <li className="min-w-0">
      <button type="button" onClick={onClick} aria-current={selected || undefined} className={`flex w-full items-center gap-3 rounded-lg p-1.5 text-left ${selected ? "bg-muted" : "hover:bg-muted/60"}`}>
        {media}
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
            <span className="min-w-0 truncate">{title}</span>
          </span>
          <span className="text-muted-foreground block truncate text-xs">{subtitle}</span>
        </span>
      </button>
    </li>
  );
}

export function ListPager({ total, page, pageCount, pageSize, onPage, onPageSize, aside }: { total: number; page: number; pageCount: number; pageSize: number; onPage: (n: number) => void; onPageSize: (n: number) => void; aside?: ReactNode }) {
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1).filter((n) => Math.abs(n - page) <= 2);
  return (
    <div className="text-muted-foreground grid gap-1 border-t px-3 py-2 text-[11px]">
      <div className="flex items-center justify-between gap-2">
        <span className="tabular-nums">{t("list.showing", { from: total ? (page - 1) * pageSize + 1 : 0, to: Math.min(page * pageSize, total), total })}</span>
        {aside}
      </div>
      <div className="flex items-center justify-between gap-1">
        <nav className="flex items-center gap-0.5" aria-label={t("list.pagination")}>
          <button type="button" className={`${button("ghost", "icon")} size-7`} aria-label={t("list.prev")} disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <ChevronLeft />
          </button>
          {pages.map((n) => (
            <button key={n} type="button" className={`${button(n === page ? "outline" : "ghost", "icon")} size-7 text-[11px]`} aria-label={t("list.page", { n })} aria-current={n === page ? "page" : undefined} onClick={() => onPage(n)}>
              {n}
            </button>
          ))}
          <button type="button" className={`${button("ghost", "icon")} size-7`} aria-label={t("list.next")} disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
            <ChevronRight />
          </button>
        </nav>
        <Select aria-label={t("list.perPage")} size="sm" className="w-20" value={String(pageSize)} onChange={(v) => onPageSize(Number(v))} options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))} />
      </div>
    </div>
  );
}
