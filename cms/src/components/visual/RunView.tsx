import { Brain, ChevronRight, Circle, CircleCheck, CircleX, Ellipsis, FileSearch, ListChecks, Loader2 } from "lucide-react";
import { t } from "@/lib/i18n-react";

/** One AI request as it runs: the plan, the step in progress, files read and the model's reasoning. */
export type Run = { steps: string[]; current: number; actions: string[]; thoughts: string; started: number; ended?: number; failed?: boolean };

const seconds = (run: Run) => Math.max(1, Math.round(((run.ended ?? Date.now()) - run.started) / 1000));

export default function RunView({ run }: { run: Run }) {
  const live = !run.ended;
  const done = live ? run.current : run.failed ? run.current : run.steps.length;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1.5 text-sm">
      {(run.thoughts || live) && (
        <details className="group" open={live && !!run.thoughts}>
          <summary className="text-muted-foreground hover:text-foreground flex cursor-pointer list-none items-center gap-2">
            <Brain className="size-4 text-violet-500" />
            {live ? t("visual.thinking") : t("visual.thought", { n: seconds(run) })}
            {run.thoughts && <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />}
          </summary>
          {run.thoughts && <p className="text-muted-foreground mt-1.5 max-h-48 overflow-y-auto border-l-2 pl-3 text-xs whitespace-pre-wrap wrap-anywhere">{run.thoughts.trim()}</p>}
        </details>
      )}
      {run.actions.length > 0 && (
        <details className="group">
          <summary className="text-muted-foreground hover:text-foreground flex cursor-pointer list-none items-center gap-2">
            <Ellipsis className="size-4 rounded-full border text-sky-500" />
            {run.actions.length === 1 ? t("visual.oneAction") : t("visual.actions", { n: run.actions.length })}
            <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />
          </summary>
          <ul className="mt-1 grid gap-1 border-l-2 pl-3">
            {run.actions.map((a, i) => (
              <li key={i} className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs">
                <FileSearch className="size-3.5 shrink-0 text-sky-500" />
                <span className="truncate">{a}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {run.steps.length > 0 && (
        <details className="group" open={live}>
          <summary className="flex cursor-pointer list-none items-center gap-2">
            <ListChecks className="size-4 text-emerald-500" />
            {t("visual.plan")} <span className="text-muted-foreground tabular-nums">{done}/{run.steps.length}</span>
            <ChevronRight className="text-muted-foreground size-3.5 transition-transform group-open:rotate-90" />
          </summary>
          <ol className="mt-1.5 grid gap-1.5 border-l-2 pl-3">
            {run.steps.map((s, i) => {
              const state = i < done ? "done" : i === run.current && live ? "doing" : i === run.current && run.failed ? "failed" : "todo";
              return (
                <li key={s} className={`flex min-w-0 items-center gap-2 text-xs ${state === "todo" ? "text-muted-foreground" : ""}`}>
                  {state === "done" ? (
                    <CircleCheck className="size-4 shrink-0 text-emerald-500" />
                  ) : state === "doing" ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-blue-500" />
                  ) : state === "failed" ? (
                    <CircleX className="text-destructive size-4 shrink-0" />
                  ) : (
                    <Circle className="size-4 shrink-0 opacity-50" />
                  )}
                  <span className="truncate">{s}</span>
                </li>
              );
            })}
          </ol>
        </details>
      )}
    </div>
  );
}
