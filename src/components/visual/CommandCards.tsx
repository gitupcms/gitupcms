/** The slash commands' parts of the chat: the list while one is typed, and the changes to confirm. */
import { Check, CircleAlert, Copy, Loader2, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { button } from "@/components/ui/island";
import type { Command } from "@/lib/commands";
import type { Call } from "@/lib/commandstep";
import { t, type Key } from "@/lib/i18n-react";

export const aboutCommand = (id: string) => t(`cmd.${id}` as Key);

export function CommandList({ id, list, active, onPick, onActive }: { id: string; list: Command[]; active: number; onPick: (c: Command) => void; onActive: (i: number) => void }) {
  const box = useRef<HTMLUListElement>(null);
  // In braces: scrollIntoView answers with a promise in new browsers, which React would call as a cleanup.
  useEffect(() => {
    box.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <ul ref={box} id={id} role="listbox" aria-label={t("cmd.title")} className="bg-popover text-popover-foreground absolute inset-x-0 bottom-full z-20 mb-2 max-h-72 overflow-y-auto rounded-xl border p-1 shadow-lg">
      {list.map((c, i) => (
        // Mouse down, not click: the textarea keeps its focus.
        <li key={c.id} id={`${id}-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => (e.preventDefault(), onPick(c))} onMouseMove={() => i !== active && onActive(i)} className="aria-selected:bg-muted grid cursor-pointer gap-0.5 rounded-lg px-2.5 py-1.5">
          <span className="font-mono text-sm font-medium">/{c.id}</span>
          <span className="text-muted-foreground text-xs">{aboutCommand(c.id)}</span>
        </li>
      ))}
    </ul>
  );
}

const shown = (v: unknown) => (typeof v === "string" ? v : Array.isArray(v) && v.every((x) => typeof x === "string") ? v.map((x) => `\n- ${x}`).join("") : JSON.stringify(v));

export type CallState = "pending" | "running" | "done" | "failed" | "declined";
/** What a command wants to change, with exactly what is sent: nothing runs before Confirm. */
export function ConfirmCard({ calls, state, links = [], disabled, onConfirm, onDecline }: { calls: Call[]; state: CallState; links?: string[]; disabled: boolean; onConfirm: () => void; onDecline: () => void }) {
  return (
    <div className="grid min-w-0 gap-2">
      <ul className="grid min-w-0 gap-1.5">
        {calls.map((c, i) => (
          <li key={i} className="min-w-0 rounded-lg border">
            <details open={calls.length === 1}>
              <summary className="cursor-pointer px-2.5 py-1.5 text-sm wrap-anywhere">{c.title}</summary>
              <dl className="text-muted-foreground grid gap-0.5 border-t px-2.5 py-1.5 font-mono text-[11px] wrap-anywhere">
                <div>{c.op}</div>
                {/* The ids of listed changes say nothing to a reader. */}
                {Object.entries(c.input).filter(([k]) => !(k === "ids" && c.input.changes)).map(([k, v]) => <div key={k} className="max-h-64 overflow-y-auto whitespace-pre-line">{k}: {shown(v)}</div>)}
              </dl>
            </details>
          </li>
        ))}
      </ul>
      {state === "pending" && calls.some((c) => c.final) && <p className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400"><CircleAlert className="size-3.5 shrink-0" /> {t("cmd.final")}</p>}
      {state === "pending" || state === "running" ? (
        <div className="flex gap-2">
          <button type="button" className={button("primary", "sm")} disabled={disabled || state === "running"} onClick={onConfirm}>{state === "running" ? <Loader2 className="animate-spin" /> : <Check />} {t("cmd.confirm")}</button>
          <button type="button" className={button("outline", "sm")} disabled={disabled || state === "running"} onClick={onDecline}><X /> {t("cmd.decline")}</button>
        </div>
      ) : (
        <p className={`text-xs ${state === "failed" ? "text-destructive" : "text-muted-foreground"}`}>{t(`cmd.state.${state}` as Key)}</p>
      )}
      {links.map((l) => (
        <span key={l} className="flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-xs">
          <span className="min-w-0 flex-1 truncate">{l}</span>
          <button type="button" className={button("ghost", "icon")} aria-label={t("cmd.copy")} title={t("cmd.copy")} onClick={() => void navigator.clipboard.writeText(l)}><Copy /></button>
        </span>
      ))}
    </div>
  );
}
