import { useEffect, useState } from "react";
import { t, type Key } from "@/lib/i18n-react";
import { BUILD_CURSORS, blocksFor, creatingPercent, cursorPoint, revealProgress, type BuildBlockId } from "@/lib/buildAnimation";

type Props = { states: { state: string; percent?: number }[]; done: boolean; active?: boolean; template?: string | null; thumbnail?: string | null };

/** The editor's preview side while a template installs: the chosen template's preview sits under Figma-style multiplayer cursors and selection boxes, with skeleton blocks as fallback. */
export default function BuildPreview({ states, done, active = true, template, thumbnail }: Props) {
  const [elapsed, setElapsed] = useState(0);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    if (done || !active) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      setElapsed(now - start);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [done, active]);

  const at = done || !active ? 60_000 : elapsed;
  const percent = creatingPercent(states);
  const { blocks, order } = blocksFor(template);
  const previewSrc = template && thumbnail ? thumbnail : null;
  const showPreview = Boolean(previewSrc) && failedSrc !== previewSrc;
  const selections = new Map<BuildBlockId, { color: string }>();
  const cursors = !active || done ? [] : BUILD_CURSORS.map((track, i) => {
    const point = cursorPoint(track, at, i, blocks);
    if (!selections.has(point.active)) selections.set(point.active, { color: track.color });
    return { track, point };
  });

  return (
    <section aria-label={t("maps.livePreview")} className="flex min-h-0 flex-1 flex-col p-4 sm:p-6">
      {active && (
        <div className="bg-muted/40 relative hidden min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-xl border p-6 motion-reduce:flex">
          <p className="text-sm font-medium">{t("maps.liveBuilding")}</p>
          <div className="bg-muted h-1.5 w-full max-w-sm overflow-hidden rounded-full">
            <div className="bg-primary h-full transition-[width] duration-700" style={{ width: `${percent}%` }} />
          </div>
          <span className="text-muted-foreground text-xs tabular-nums">{percent}%</span>
        </div>
      )}

      <div
        className={`bg-background relative min-h-0 flex-1 overflow-hidden rounded-xl border shadow-sm motion-reduce:hidden ${showPreview ? "flex items-center justify-center" : ""} ${active ? "" : "opacity-60"}`}
        style={showPreview ? { containerType: "size" } : undefined}
      >
        <div className={showPreview ? "relative aspect-video" : "contents"} style={showPreview ? { width: "min(100cqw, calc(100cqh * 16 / 9))" } : undefined}>
        {showPreview && (
          <img
            src={previewSrc!}
            alt=""
            aria-hidden="true"
            onError={() => setFailedSrc(previewSrc)}
            className="pointer-events-none absolute inset-0 size-full object-fill select-none"
          />
        )}
        {order.map((id, index) => {
          const b = blocks[id];
          const p = revealProgress(index, at);
          const sel = selections.get(id);
          return (
            <div
              key={id}
              className="pointer-events-none absolute"
              style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%`, opacity: p, transform: `translateY(${(1 - p) * 10}px)` }}
            >
              {!showPreview && <Skeleton id={id} />}
              {sel && (
                <div className="pointer-events-none absolute inset-0 rounded-sm border-2 border-blue-500">
                  <span className="absolute -top-1.5 -left-1.5 size-2 border border-blue-500 bg-white" />
                  <span className="absolute -top-1.5 -right-1.5 size-2 border border-blue-500 bg-white" />
                  <span className="absolute -bottom-1.5 -left-1.5 size-2 border border-blue-500 bg-white" />
                  <span className="absolute -right-1.5 -bottom-1.5 size-2 border border-blue-500 bg-white" />
                  <span className="absolute -bottom-5 left-0 rounded bg-blue-500 px-1 py-0.5 font-mono text-[10px] leading-none text-white">{b.size}</span>
                </div>
              )}
            </div>
          );
        })}

        {cursors.map(({ track, point }) => (
          <div key={track.id} className="pointer-events-none absolute z-10" style={{ left: `${point.x}%`, top: `${point.y}%` }}>
            <svg width="14" height="16" viewBox="0 0 14 16" className="drop-shadow-sm" aria-hidden="true">
              <path d="M1 1l11 5.2-4.6 1.2L5.1 14z" fill={track.color} stroke="white" strokeWidth="1" />
            </svg>
            <span className="ml-3 rounded px-1.5 py-0.5 text-[10px] font-medium leading-none text-white" style={{ backgroundColor: track.color }}>
              {t(track.labelKey as Key)}
            </span>
          </div>
        ))}
        </div>
      </div>
    </section>
  );
}

function Skeleton({ id }: { id: BuildBlockId }) {
  const line = "bg-muted rounded-sm";
  if (id === "bar")
    return (
      <div className="bg-card flex h-full items-center justify-between rounded-md border px-3">
        <span className="bg-primary/40 size-4 rounded-full" />
        <span className="flex items-center gap-2">
          <span className={`${line} h-1.5 w-8`} />
          <span className={`${line} h-1.5 w-8`} />
          <span className={`${line} h-1.5 w-8`} />
        </span>
      </div>
    );
  if (id === "hero")
    return (
      <div className="bg-card flex h-full items-center gap-4 rounded-md border p-3 sm:p-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className={`${line} h-3 w-3/4`} />
          <span className="flex items-center gap-1">
            <span className={`${line} h-1.5 w-full max-w-40`} />
            <span className="bg-primary h-3 w-px animate-pulse" />
          </span>
          <span className={`${line} h-1.5 w-2/3`} />
          <span className="bg-primary/50 mt-1 h-5 w-20 rounded" />
        </div>
        <div className="bg-muted hidden h-full w-2/5 rounded sm:block" />
      </div>
    );
  if (id === "cards")
    return (
      <div className="grid h-full grid-cols-3 gap-2 sm:gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="bg-card flex flex-col gap-1.5 rounded-md border p-2">
            <span className={`${line} h-2/5 w-full`} />
            <span className={`${line} h-1.5 w-3/4`} />
            <span className="flex items-center gap-1">
              <span className={`${line} h-1.5 w-1/2`} />
              {i === 0 && <span className="bg-primary h-2.5 w-px animate-pulse" />}
            </span>
          </div>
        ))}
      </div>
    );
  return (
    <div className="bg-card flex h-full items-start justify-between gap-4 rounded-md border p-3">
      {[0, 1, 2].map((i) => (
        <span key={i} className="flex flex-1 flex-col gap-1.5">
          <span className={`${line} h-1.5 w-1/2`} />
          <span className={`${line} h-1.5 w-3/4`} />
          <span className={`${line} h-1.5 w-2/3`} />
        </span>
      ))}
    </div>
  );
}
