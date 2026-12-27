import { useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n-react";
import type { Chip } from "@/lib/suggestions";

type Props = {
  api: string;
  page: string;
  /** What the owner asked for in this chat, oldest first: the ideas follow it and do not repeat it. */
  asked: string[];
  /** The selected elements' labels: the ideas are about them. */
  picked: string[];
  /** The rendered page's headings, when the preview can be read. */
  outline: () => string[];
  /** The AI is working: no new ideas until it is done. */
  busy: boolean;
  /** The preview shows the page, so `outline` reads this one. */
  ready: boolean;
  onPick: (prompt: string) => void;
};

// Kept for the tab: going back to a page, or reloading, costs no new AI call.
const store = (key: string) => `gitupcms-ideas:${key}`;
const load = (key: string): Chip[] | null => {
  try {
    return JSON.parse(sessionStorage.getItem(store(key)) ?? "null");
  } catch {
    return null;
  }
};

/** Ideas for the page being looked at, above the message box: one click asks the AI for it. */
export default function Suggestions({ api, page, asked, picked, outline, busy, ready, onPick }: Props) {
  const key = JSON.stringify([api, page, asked.length, asked.at(-1) ?? "", picked]);
  const [chips, setChips] = useState<{ key: string; list: Chip[] } | null>(null);
  const list = chips?.key === key ? chips.list : null;
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (busy || !ready) return;
    const known = load(key);
    if (known) return setChips({ key, list: known });
    const stop = new AbortController();
    // A moment on the page first: clicking through pages asks nothing.
    const timer = setTimeout(async () => {
      let found: Chip[] = [];
      try {
        const res = await fetch(`${api}/visual/edit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "suggest", page, asked: asked.slice(-8), picked, outline: outline() }), signal: stop.signal });
        found = res.ok ? ((await res.json()).data ?? []) : [];
        if (found.length) sessionStorage.setItem(store(key), JSON.stringify(found));
      } catch {}
      if (!stop.signal.aborted) setChips({ key, list: found });
    }, 1500);
    return () => (clearTimeout(timer), stop.abort());
  }, [key, busy, ready]);
  useEffect(() => void (row.current && (row.current.scrollLeft = 0)), [key]);

  if (busy || list?.length === 0) return null;
  return (
    <div
      ref={row}
      role="group"
      aria-label={t("visual.ideas")}
      aria-busy={!list}
      onWheel={(e) => !e.deltaX && (e.currentTarget.scrollLeft += e.deltaY)}
      className="flex min-w-0 gap-2 overflow-x-auto p-0.5 [scrollbar-width:none]"
    >
      {list
        ? list.map((c) => (
            <button key={c.label} type="button" title={c.prompt} onClick={() => onPick(c.prompt)} className="bg-muted/50 hover:bg-muted focus-visible:ring-ring/50 h-8 shrink-0 rounded-full border px-3 text-xs font-medium whitespace-nowrap outline-none focus-visible:ring-3">
              {c.label}
            </button>
          ))
        : [32, 28, 36].map((w) => <span key={w} aria-hidden="true" className="bg-muted h-8 shrink-0 animate-pulse rounded-full motion-reduce:animate-none" style={{ width: w * 4 }} />)}
    </div>
  );
}
