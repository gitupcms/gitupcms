import { useEffect, useRef, useState } from "react";
import { t, type Key } from "@/lib/i18n-react";
import { BUILD_BLOCKS, BUILD_CURSORS, activeProgress, cardProgress, creatingPercent, fillCards, sectionProgress, typedText, type BuildBlock, type BuildBlockId, type PreviewContent } from "@/lib/buildAnimation";
import { TEMPLATE_SELECTORS, applyDemo, findDemoElements } from "@/lib/demoAnimate";
import { paletteCss, type Palette } from "@/lib/palette";
import { createDemoBuild, demoUrl, type DemoBuild } from "@/lib/demoBuild";

type Props = { states: { state: string; percent?: number; step?: string }[]; done: boolean; active?: boolean; template?: string | null; content?: PreviewContent; locale?: string | null; languages?: readonly string[] | null; palette?: Palette | null };

const DESIGN_WIDTH = 1280;
const DESIGN_HEIGHT = 720;
/** Extra unlabelled collaborators so the canvas feels busy, like a multiplayer design file. */
const EXTRA_CURSOR_COLORS = ["#ef4444", "#22c55e", "#f97316", "#3b82f6"];

/** The editor's preview side while a template installs: the template's real demo home page in an iframe, built up element by element with live cursors as the build progresses. */
export default function BuildPreview({ states, done, active = true, template, content = {}, locale, languages, palette }: Props) {
  const percent = creatingPercent(states);
  const progress = activeProgress(states);
  const shownPercent = done || !active ? 100 : progress.percent;
  const hasDemo = Boolean(template && template in TEMPLATE_SELECTORS);
  const demo = template ? demoUrl(template, locale, languages) : "";

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const buildRef = useRef<DemoBuild | null>(null);
  const [frame, setFrame] = useState({ scale: 1, height: DESIGN_HEIGHT });
  const scale = frame.scale;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(false);

  // Read by the animation loop every frame without restarting it.
  const statusRef = useRef({ percent: progress.percent, done });
  statusRef.current = { percent: progress.percent, done };
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const contentRef = useRef(content);
  contentRef.current = content;
  const contentKey = JSON.stringify(content);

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
  }, [demo]);

  useEffect(() => buildRef.current?.setScale(scale), [scale]);

  // Owner content goes into the page once; while the build runs the page is then rebuilt frame by frame. Done mid-run lets the build rush to the end instead of cutting it.
  useEffect(() => {
    if (!hasDemo || !ready || failed) return;
    const doc = iframeRef.current?.contentDocument;
    if (!doc || !doc.querySelector("main") || !doc.querySelector("h1")) {
      setFailed(true);
      return;
    }
    applyDemo(doc, { percent: 100, done: true, content: contentRef.current, template });
    if (reduced || !active || statusRef.current.done) {
      doc.defaultView?.scrollTo(0, 0);
      return;
    }
    const cursors = [...BUILD_CURSORS.map((c) => ({ color: c.color, label: t(c.labelKey as Key) })), ...EXTRA_CURSOR_COLORS.map((color) => ({ color }))];
    const build = createDemoBuild(doc, { keep: findDemoElements(doc, template).barRoots, cursors, scale: scaleRef.current });
    buildRef.current = build;
    let raf = 0;
    const loop = (now: number) => {
      if (build.tick(now, statusRef.current)) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      build.destroy();
      buildRef.current = null;
    };
  }, [hasDemo, ready, failed, reduced, active, contentKey, template, demo]);

  // The picked colours, in the demo page as they will be on the site.
  const colours = template && palette ? paletteCss(template, palette) : "";
  useEffect(() => {
    const doc = ready ? iframeRef.current?.contentDocument : null;
    if (!doc) return;
    const style = doc.createElement("style");
    style.textContent = colours;
    doc.head.append(style);
    return () => style.remove();
  }, [ready, colours]);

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
              src={demo}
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
