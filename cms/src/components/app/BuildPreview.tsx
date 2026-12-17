import { useEffect, useRef, useState } from "react";
import { t, type Key } from "@/lib/i18n-react";
import { BUILD_BLOCKS, activeProgress, cardProgress, creatingPercent, fillCards, sectionProgress, stageFor, typedText, type BuildBlock, type BuildBlockId, type BuildStage, type PreviewContent } from "@/lib/buildAnimation";
import { TEMPLATE_SELECTORS, activeCardIndex, applyDemo, cursorPointInRect, findCards, focusElement, measureDemo, scaledRect } from "@/lib/demoAnimate";

type Props = { states: { state: string; percent?: number; step?: string }[]; done: boolean; active?: boolean; template?: string | null; content?: PreviewContent };

type Overlay = {
  selected: { left: number; top: number; width: number; height: number; label: string } | null;
  cursors: { id: string; labelKey: string; color: string; left: number; top: number }[];
};

const EMPTY_OVERLAY: Overlay = { selected: null, cursors: [] };
const DESIGN_WIDTH = 1280;
const DESIGN_HEIGHT = 720;

/** The editor's preview side while a template installs: the template's real demo home page in an iframe, with its live DOM faded, typed and highlighted as the build progresses. */
export default function BuildPreview({ states, done, active = true, template, content = {} }: Props) {
  const percent = creatingPercent(states);
  const progress = activeProgress(states);
  const live = active && !done;
  const shownPercent = done || !active ? 100 : progress.percent;
  const hasDemo = Boolean(template && template in TEMPLATE_SELECTORS);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastFocus = useRef("");
  const [frame, setFrame] = useState({ scale: 1, height: DESIGN_HEIGHT });
  const scale = frame.scale;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [overlay, setOverlay] = useState<Overlay>(EMPTY_OVERLAY);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const nextScale = Math.max(0.1, wrap.clientWidth / DESIGN_WIDTH);
      const nextHeight = Math.max(1, Math.round(wrap.clientHeight / nextScale));
      setFrame((prev) => (prev.scale === nextScale && prev.height === nextHeight ? prev : { scale: nextScale, height: nextHeight }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [hasDemo]);

  useEffect(() => {
    setReady(false);
    setFailed(false);
    lastFocus.current = "";
    setOverlay(EMPTY_OVERLAY);
  }, [template]);

  useEffect(() => {
    if (!hasDemo || !ready || failed || !iframeRef.current) return;
    const doc = iframeRef.current.contentDocument;
    if (!doc || !doc.querySelector("main") || !doc.querySelector("h1")) {
      setFailed(true);
      return;
    }
    if (reduced) {
      setOverlay(EMPTY_OVERLAY);
      return;
    }
    if (!live) {
      applyDemo(doc, { percent: 100, step: progress.step, done: true, content, template });
      setOverlay(EMPTY_OVERLAY);
      if (lastFocus.current !== "static") {
        lastFocus.current = "static";
        focusElement(doc, { percent: 100, done: true, template });
      }
      return;
    }
    applyDemo(doc, { percent: progress.percent, step: progress.step, done: false, content, template });

    const stage: BuildStage = stageFor(progress.step, progress.percent);
    const cardCount = findCards(doc, template).length;
    const key = `${stage}-${activeCardIndex(cardCount, progress.percent)}`;
    if (lastFocus.current !== key) {
      lastFocus.current = key;
      focusElement(doc, { percent: progress.percent, step: progress.step, done: false, template });
    }

    const measured = measureDemo(doc, { percent: progress.percent, step: progress.step, done: false, template });
    const selected = measured.selected ? (() => {
      const box = scaledRect(measured.selected.rect, scale);
      return { left: box.left, top: box.top, width: box.width, height: box.height, label: measured.selected.size };
    })() : null;
    const cursors = measured.cursors.map((cursor) => {
      const point = cursorPointInRect(cursor.rect, cursor.id, cursor.index);
      return { id: cursor.id, labelKey: cursor.labelKey, color: cursor.color, left: point.x * scale, top: point.y * scale };
    });
    setOverlay({ selected, cursors });
  }, [hasDemo, ready, failed, reduced, live, progress.percent, progress.step, done, content, template, scale]);

  const onLoad = () => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc || !doc.querySelector("main") || !doc.querySelector("h1")) {
      setFailed(true);
      return;
    }
    setReady(true);
  };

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

      <div className={`bg-background relative min-h-0 flex-1 overflow-hidden rounded-xl border shadow-sm motion-reduce:hidden ${active ? "" : "opacity-60"}`}>
        {hasDemo && !failed ? (
          <div ref={wrapRef} className="relative h-full w-full overflow-hidden">
            <iframe
              ref={iframeRef}
              src={`/demo/${template}/index.html`}
              title={t("maps.livePreview")}
              aria-hidden="true"
              tabIndex={-1}
              sandbox="allow-same-origin"
              scrolling="no"
              className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
              style={{ width: DESIGN_WIDTH, height: frame.height, transform: `scale(${scale})` }}
              onLoad={onLoad}
              onError={() => setFailed(true)}
            />

            {live && overlay.selected && (
              <div className="pointer-events-none absolute z-10 rounded-sm border-2 border-blue-500" style={{ left: overlay.selected.left, top: overlay.selected.top, width: overlay.selected.width, height: overlay.selected.height }}>
                <span className="absolute -top-1.5 -left-1.5 size-2 border border-blue-500 bg-white" />
                <span className="absolute -top-1.5 -right-1.5 size-2 border border-blue-500 bg-white" />
                <span className="absolute -bottom-1.5 -left-1.5 size-2 border border-blue-500 bg-white" />
                <span className="absolute -right-1.5 -bottom-1.5 size-2 border border-blue-500 bg-white" />
                <span className="absolute -bottom-5 left-0 rounded bg-blue-500 px-1 py-0.5 font-mono text-[10px] leading-none text-white">{overlay.selected.label}</span>
              </div>
            )}

            {live && overlay.cursors.map((cursor) => (
              <div key={cursor.id} className="pointer-events-none absolute z-20" style={{ left: cursor.left, top: cursor.top }}>
                <svg width="14" height="16" viewBox="0 0 14 16" className="drop-shadow-sm" aria-hidden="true">
                  <path d="M1 1l11 5.2-4.6 1.2L5.1 14z" fill={cursor.color} stroke="white" strokeWidth="1" />
                </svg>
                <span className="ml-3 rounded px-1.5 py-0.5 text-[10px] leading-none font-medium whitespace-nowrap text-white" style={{ backgroundColor: cursor.color }}>
                  {t(cursor.labelKey as Key)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="pointer-events-none absolute inset-0 select-none" aria-hidden="true">
            <GenericMock content={content} percent={shownPercent} />
          </div>
        )}
      </div>
    </section>
  );
}

const rect = (blocks: Record<BuildBlockId, BuildBlock>, id: BuildBlockId) => {
  const b = blocks[id];
  return { left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` };
};

const clean = (value?: string) => (value ?? "").trim();

/** Text with fallback: real owner data first, else the template's own example copy in a lighter placeholder tone. Future sections stay laid out but faint, active ones type character by character. */
function Txt({ value, fallback, p, className = "", style }: { value?: string; fallback?: string; p: number; className?: string; style?: { fontFamily?: string } }) {
  const real = clean(value);
  const text = real || fallback || "";
  if (!text) return null;
  const placeholder = !real;
  const tone = p <= 0 ? "opacity-25" : placeholder ? "opacity-60" : "";
  const visible = p <= 0 ? text : typedText(text, p);
  return (
    <span className={`${className} ${tone}`} style={style}>
      {visible || "\u00a0"}
      {p > 0 && p < 1 && <span aria-hidden="true" className="ml-px inline-block h-[0.85em] w-px animate-pulse bg-current align-middle" />}
    </span>
  );
}

function Langs({ locales, fallback, p, chip = "" }: { locales: string[]; fallback: string[]; p: number; chip?: string }) {
  const real = locales.length > 0;
  const list = real ? locales : fallback;
  return (
    <span className={`flex gap-0.5 ${p <= 0 ? "opacity-25" : real ? "" : "opacity-60"}`}>
      {list.map((l) => (
        <span key={l} className={`rounded-sm border px-1 text-[7px] leading-tight ${chip}`}>{p <= 0 ? l : typedText(l, p)}</span>
      ))}
    </span>
  );
}

const NavRow = ({ items, p, className = "" }: { items: string[]; p: number; className?: string }) => (
  <span className={`flex items-center gap-2 ${className}`}>
    {items.map((item) => <Txt key={item} fallback={item} p={p} className="whitespace-nowrap" />)}
  </span>
);

/** Last-resort skeleton only shown when a template's demo page is missing or fails to load. */
function GenericMock({ content, percent }: { content: PreviewContent; percent: number }) {
  const blocks = BUILD_BLOCKS;
  const brand = clean(content.brand) || undefined;
  const services = (content.services ?? []).map(clean).filter(Boolean).slice(0, 3);
  const locales = (content.locales ?? []).map((l) => l.toUpperCase()).slice(0, 5);
  const pBar = sectionProgress("bar", percent);
  const pHero = sectionProgress("hero", percent);
  const pCards = sectionProgress("cards", percent);
  const pFooter = sectionProgress("footer", percent);
  const cards = fillCards(services, [
    { title: "Consulting", text: "Advice that turns your goals into a clear plan." },
    { title: "Design", text: "A thoughtful look that fits your business." },
    { title: "Support", text: "Help whenever you need it, after launch too." },
  ]);
  return (
    <div className="absolute inset-0 bg-[#f6f6f4] text-neutral-900">
      <div className="absolute flex items-center justify-between gap-2 rounded-md border bg-white px-2" style={rect(blocks, "bar")}>
        <span className="flex min-w-0 items-center gap-1 text-[9px] font-semibold"><span className="size-3 shrink-0 rounded-full bg-neutral-300" /><Txt value={brand} fallback="Your Business" p={pBar} className="truncate" /></span>
        <NavRow items={["Home", "Services", "About", "Contact"]} p={pBar} className="hidden text-[7px] sm:flex" />
        <Langs locales={locales} fallback={["EN"]} p={pBar} chip="border-neutral-200 bg-neutral-50 text-neutral-600" />
      </div>
      <div className="absolute flex flex-col justify-center gap-1.5 overflow-hidden rounded-md border bg-white p-2" style={rect(blocks, "hero")}>
        <p className="text-[15px] leading-tight font-semibold"><Txt value={brand} fallback="Your Business" p={pHero} /></p>
        <p className="text-[8px] text-neutral-500"><Txt value={content.description} fallback="A clear, friendly website for your business." p={pHero} /></p>
        <span className="flex w-fit items-center rounded bg-neutral-900 px-2 py-1 text-[7px] text-white"><Txt fallback="Get in touch" p={pHero} /></span>
      </div>
      <div className="absolute grid grid-cols-3 gap-1.5" style={rect(blocks, "cards")}>
        {cards.map((card, i) => {
          const p = cardProgress(i, cards.length, pCards);
          return (
            <div key={card.title.fallback} className="flex min-h-0 flex-col gap-1 overflow-hidden rounded-md border bg-white p-1.5">
              <Txt value={card.title.value} fallback={card.title.fallback} p={p} className="text-[9px] font-semibold" />
              <Txt fallback={card.text} p={p} className="text-[6.5px] text-neutral-500" />
            </div>
          );
        })}
      </div>
      <div className="absolute flex items-center justify-between gap-2 overflow-hidden rounded-md bg-neutral-900 p-2 text-white" style={rect(blocks, "footer")}>
        <Txt value={brand} fallback="Your Business" p={pFooter} className="text-[9px] font-semibold" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-[7px] text-white/80">
          <Txt value={content.phone} fallback="+1 555 010 0100" p={pFooter} />
          <Txt value={content.email} fallback="hello@example.com" p={pFooter} />
          <Txt value={content.address} fallback="123 Main Street, Springfield" p={pFooter} className="truncate" />
        </span>
        <Langs locales={locales} fallback={["EN"]} p={pFooter} chip="border-white/20 bg-white/10 text-white" />
      </div>
    </div>
  );
}
