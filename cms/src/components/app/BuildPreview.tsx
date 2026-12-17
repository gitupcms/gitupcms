import { t, type Key } from "@/lib/i18n-react";
import { BUILD_BLOCKS, BUILD_CURSORS, activeProgress, cursorPointFor, creatingPercent, sectionProgress, stageFor, typedText, type BuildBlockId, type BuildStage, type PreviewContent } from "@/lib/buildAnimation";

type Props = { states: { state: string; percent?: number; step?: string }[]; done: boolean; active?: boolean; template?: string | null; content?: PreviewContent };

/** The editor's preview side while a template installs: a live mock of the template's home page, driven by the real build percent/step and filled with the owner's own business details. */
export default function BuildPreview({ states, done, active = true, template, content = {} }: Props) {
  const percent = creatingPercent(states);
  const progress = activeProgress(states);
  const live = active && !done;
  const shownPercent = done || !active ? 100 : progress.percent;
  const activeStage = active ? stageFor(progress.step, progress.percent) : null;
  const blocks = BUILD_BLOCKS;
  const cursors = live ? BUILD_CURSORS.map((track, i) => ({ track, point: cursorPointFor(track, activeStage ?? "bar", blocks, i) })) : [];
  const selected = live && activeStage ? { id: activeStage, block: blocks[activeStage] } : null;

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
        <MockPage template={template} content={content} percent={shownPercent} />

        {selected && (
          <div className="pointer-events-none absolute z-10 rounded-sm border-2 border-blue-500" style={{ left: `${selected.block.x}%`, top: `${selected.block.y}%`, width: `${selected.block.w}%`, height: `${selected.block.h}%` }}>
            <span className="absolute -top-1.5 -left-1.5 size-2 border border-blue-500 bg-white" />
            <span className="absolute -top-1.5 -right-1.5 size-2 border border-blue-500 bg-white" />
            <span className="absolute -bottom-1.5 -left-1.5 size-2 border border-blue-500 bg-white" />
            <span className="absolute -right-1.5 -bottom-1.5 size-2 border border-blue-500 bg-white" />
            <span className="absolute -bottom-5 left-0 rounded bg-blue-500 px-1 py-0.5 font-mono text-[10px] leading-none text-white">{selected.block.size}</span>
          </div>
        )}

        {cursors.map(({ track, point }) => (
          <div key={track.id} className="pointer-events-none absolute z-20" style={{ left: `${point.x}%`, top: `${point.y}%` }}>
            <svg width="14" height="16" viewBox="0 0 14 16" className="drop-shadow-sm" aria-hidden="true">
              <path d="M1 1l11 5.2-4.6 1.2L5.1 14z" fill={track.color} stroke="white" strokeWidth="1" />
            </svg>
            <span className="ml-3 rounded px-1.5 py-0.5 text-[10px] font-medium leading-none text-white" style={{ backgroundColor: track.color }}>
              {t(track.labelKey as Key)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

const rect = (id: BuildBlockId) => {
  const b = BUILD_BLOCKS[id];
  return { left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` };
};

const Sk = ({ className = "" }: { className?: string }) => <span aria-hidden="true" className={`inline-block rounded-sm align-middle ${className}`} style={{ background: "currentColor", opacity: 0.15 }} />;

/** Typewriter text: a skeleton bar while unknown or not yet started, then characters revealed by fraction, with a caret while writing. */
function Txt({ value, p, className = "", skel = "w-24" }: { value?: string; p: number; className?: string; skel?: string }) {
  const text = (value ?? "").trim();
  if (!text || p <= 0) return <Sk className={`h-[0.7em] ${skel}`} />;
  return (
    <span className={className}>
      {typedText(text, p)}
      {p < 1 && <span aria-hidden="true" className="ml-px inline-block h-[0.9em] w-px animate-pulse bg-current align-middle" />}
    </span>
  );
}

function Langs({ locales, p, chip = "" }: { locales: string[]; p: number; chip?: string }) {
  if (p < 1 || !locales.length) return <span className="flex gap-0.5" aria-hidden="true">{[0, 1].map((i) => <Sk key={i} className="h-2.5 w-4" />)}</span>;
  return (
    <span className="flex gap-0.5">
      {locales.map((l) => (
        <span key={l} className={`rounded-sm border px-1 text-[7px] leading-tight ${chip}`}>{l}</span>
      ))}
    </span>
  );
}

type MockProps = { content: PreviewContent; percent: number };
type SectionProps = MockProps & { pBar: number; pHero: number; pCards: number; pFooter: number; brand?: string; services: string[]; locales: string[] };

function MockPage({ template, content, percent }: MockProps & { template?: string | null }) {
  const props: SectionProps = {
    content,
    percent,
    pBar: sectionProgress("bar", percent),
    pHero: sectionProgress("hero", percent),
    pCards: sectionProgress("cards", percent),
    pFooter: sectionProgress("footer", percent),
    brand: content.brand?.trim(),
    services: (content.services ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 3),
    locales: (content.locales ?? []).map((l) => l.toUpperCase()).slice(0, 5),
  };
  return (
    <div className="pointer-events-none absolute inset-0 select-none" aria-hidden="true">
      {template === "startup-template" ? <StartupMock {...props} /> : template === "dental-clinic-starter" ? <DentalMock {...props} /> : template === "repair-services-starter" ? <RepairMock {...props} /> : template === "astro-tailwind-business-starter" ? <AstroBusinessMock {...props} /> : <GenericMock {...props} />}
    </div>
  );
}

function NavSkel({ n = 3, w = "w-6" }: { n?: number; w?: string }) {
  return (
    <span className="flex items-center gap-1">
      {Array.from({ length: n }).map((_, i) => <Sk key={i} className={`h-1 ${w}`} />)}
    </span>
  );
}

function ServiceTitle({ services, i, p, className = "" }: { services: string[]; i: number; p: number; className?: string }) {
  return <Txt value={services[i]} p={p} className={className} skel="h-2 w-3/4" />;
}

function StartupMock({ content, pBar, pHero, pCards, pFooter, brand, services, locales }: SectionProps) {
  return (
    <div className="absolute inset-0 bg-[#f7f8fb] text-[#17181c]">
      <div className="absolute flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-white px-2 shadow-sm" style={rect("bar")}>
        <span className="flex min-w-0 items-center gap-1.5 text-[10px] font-semibold">
          <span className="size-4 shrink-0 rounded-full bg-[#2f66f5]" />
          <Txt value={brand} p={pBar} skel="h-2.5 w-14" className="truncate" />
        </span>
        <NavSkel />
        <span className="flex items-center gap-1.5">
          <Langs locales={locales} p={pBar} chip="border-neutral-200 bg-neutral-50 text-neutral-600" />
          <span className="flex items-center rounded-full bg-[#2f66f5] px-2 py-1"><Sk className="h-1 w-8 text-white" /></span>
        </span>
      </div>

      <div className="absolute grid grid-cols-[1.15fr_0.85fr] gap-2 overflow-hidden rounded-xl border border-neutral-200 bg-white p-2 shadow-sm" style={rect("hero")}>
        <div className="flex min-w-0 flex-col justify-center gap-1.5">
          <span className="flex w-fit items-center gap-1 rounded-full border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-[7px] text-neutral-600">
            <span className="size-1 rounded-full bg-[#2f66f5]" />
            <Txt value={content.category} p={pHero} skel="h-1.5 w-12" />
          </span>
          <p className="text-[15px] leading-tight font-semibold tracking-tight">
            <Txt value={brand} p={pHero} skel="h-3 w-32" />
            {content.category && <span className="mt-0.5 block text-[#2f66f5]"><Txt value={content.category} p={pHero} skel="h-3 w-20" /></span>}
          </p>
          <p className="text-[8px] leading-snug text-neutral-500"><Txt value={content.description} p={pHero} skel="h-1.5 w-full" /></p>
          <div className="flex items-center gap-1">
            <span className="flex items-center rounded-full bg-[#2f66f5] px-2 py-1"><Sk className="h-1 w-8 text-white" /></span>
            <span className="flex items-center rounded-full border border-neutral-200 px-2 py-1"><Sk className="h-1 w-8" /></span>
          </div>
        </div>
        <div className="flex min-h-0 flex-col gap-1 rounded-lg border border-neutral-200 bg-neutral-50 p-1.5">
          <span className="flex gap-1">
            <span className="rounded-full bg-neutral-900 px-1.5 py-0.5"><Sk className="h-1 w-5 text-white" /></span>
            <Sk className="h-2.5 w-5" />
            <Sk className="h-2.5 w-5" />
          </span>
          <div className="min-h-0 flex-1 rounded-md bg-neutral-200/80" />
          <span className="flex gap-1">{[0, 1, 2, 3].map((i) => <Sk key={i} className="h-1 flex-1" />)}</span>
        </div>
      </div>

      <div className="absolute grid grid-cols-3 gap-1.5" style={rect("cards")}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex min-h-0 flex-col gap-1 overflow-hidden rounded-lg border border-neutral-200 bg-white p-1.5 shadow-sm">
            <span className="size-3 rounded-md bg-[#2f66f5]/15" />
            <ServiceTitle services={services} i={i} p={pCards} className="text-[9px] leading-tight font-semibold" />
            <Sk className="h-2 w-1/3" />
            <Sk className="h-1 w-full" />
            <Sk className="h-1 w-2/3" />
          </div>
        ))}
      </div>

      <div className="absolute flex items-center justify-between gap-2 overflow-hidden rounded-lg bg-neutral-900 px-2 text-white" style={rect("footer")}>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-1 text-[9px] font-semibold"><span className="size-2.5 rounded-full bg-[#2f66f5]" /><Txt value={brand} p={pFooter} skel="h-2 w-14" /></span>
          <Sk className="h-1 w-16" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-[7px] text-white/80">
          <Txt value={content.phone} p={pFooter} skel="h-1.5 w-16" />
          <Txt value={content.email} p={pFooter} skel="h-1.5 w-24" />
          <Txt value={content.address} p={pFooter} skel="h-1.5 w-32" className="truncate" />
        </span>
        <NavSkel n={2} w="w-5" />
      </div>
    </div>
  );
}

function AstroBusinessMock({ content, pBar, pHero, pCards, pFooter, brand, services, locales }: SectionProps) {
  return (
    <div className="absolute inset-0 bg-white text-black">
      <div className="absolute flex items-center justify-between gap-2 border border-neutral-300 bg-white px-2" style={rect("bar")}>
        <span className="flex min-w-0 items-center gap-1 text-[10px] font-black tracking-tight uppercase">
          <span className="size-3.5 shrink-0 bg-[#dd641e]" />
          <Txt value={brand} p={pBar} skel="h-2.5 w-20" className="truncate" />
        </span>
        <NavSkel w="w-7" />
        <span className="flex items-center gap-1.5">
          <Langs locales={locales} p={pBar} chip="rounded-none border-neutral-300 bg-neutral-100 text-black" />
          <span className="flex items-center bg-[#dd641e] px-2 py-1"><Sk className="h-1 w-8 text-white" /></span>
        </span>
      </div>

      <div className="absolute grid grid-cols-[1.35fr_1fr] gap-2 overflow-hidden border border-neutral-300 bg-white p-2" style={rect("hero")}>
        <div className="flex min-w-0 flex-col justify-center gap-1.5">
          <span className="flex w-fit items-center gap-1 border border-neutral-300 bg-neutral-100 px-1.5 py-0.5 text-[7px] font-black tracking-wider uppercase">
            <span className="size-1 rounded-full bg-[#dd641e]" />
            <Txt value={content.category} p={pHero} skel="h-1.5 w-14" />
          </span>
          <p className="text-[16px] leading-[1.05] font-black tracking-tight uppercase">
            <Txt value={brand} p={pHero} skel="h-3 w-36" />
            {content.category && <span className="block text-[#dd641e]"><Txt value={content.category} p={pHero} skel="h-3 w-24" /></span>}
          </p>
          <p className="text-[8px] leading-snug font-medium text-neutral-700"><Txt value={content.description} p={pHero} skel="h-1.5 w-full" /></p>
          <div className="flex items-center gap-1">
            <span className="flex items-center bg-[#dd641e] px-2 py-1"><Sk className="h-1 w-9 text-white" /></span>
            <span className="flex items-center border-2 border-black px-2 py-1"><Sk className="h-1 w-9" /></span>
          </div>
        </div>
        <div className="flex min-h-0 flex-col gap-1 border border-neutral-300 bg-white p-1.5">
          <span className="flex items-center justify-between border-b border-neutral-200 pb-0.5"><Sk className="h-1 w-12" /><Sk className="h-1.5 w-6" /></span>
          <div className="min-h-0 flex-1 bg-neutral-900" />
          <span className="grid grid-cols-4 gap-0.5">{[0, 1, 2, 3].map((i) => <span key={i} className="border border-neutral-200 p-0.5"><Sk className="h-1 w-full" /></span>)}</span>
        </div>
      </div>

      <div className="absolute grid grid-cols-3 gap-1.5" style={rect("cards")}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex min-h-0 flex-col gap-1 overflow-hidden border border-neutral-200 border-t-2 border-t-[#dd641e] bg-white p-1.5">
            <div className="h-1/3 min-h-0 bg-neutral-100" />
            <ServiceTitle services={services} i={i} p={pCards} className="text-[9px] leading-tight font-black uppercase" />
            <Sk className="h-1 w-full" />
            <Sk className="h-1 w-2/3" />
          </div>
        ))}
      </div>

      <div className="absolute flex items-start justify-between gap-2 overflow-hidden bg-neutral-950 p-2 text-white" style={rect("footer")}>
        <span className="flex min-w-0 flex-col gap-0.5 text-[9px] font-black uppercase"><Txt value={brand} p={pFooter} skel="h-2 w-16" /><Sk className="h-1 w-12" /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-[7px] text-white/80">
          <Txt value={content.phone} p={pFooter} skel="h-1.5 w-16" />
          <Txt value={content.email} p={pFooter} skel="h-1.5 w-24" />
          <Txt value={content.address} p={pFooter} skel="h-1.5 w-32" className="truncate" />
        </span>
        <NavSkel n={3} w="w-4" />
      </div>
    </div>
  );
}

function DentalMock({ content, pBar, pHero, pCards, pFooter, brand, services, locales }: SectionProps) {
  return (
    <div className="absolute inset-0 bg-[#f7fbfd] text-[#333a45]">
      <div className="absolute flex flex-col overflow-hidden rounded-lg border border-sky-100 bg-white shadow-sm" style={rect("bar")}>
        <div className="flex h-[36%] items-center justify-between gap-2 bg-[#12224f] px-1.5 text-[7px] text-white/85">
          <span className="flex min-w-0 items-center gap-1"><span className="size-1.5 shrink-0 rounded-full bg-[#7dd3fc]" /><Txt value={content.address} p={pBar} skel="h-1.5 w-24" className="truncate" /></span>
          <span className="flex shrink-0 items-center gap-1"><span className="size-1.5 rounded-full bg-[#7dd3fc]" /><Txt value={content.phone} p={pBar} skel="h-1.5 w-14" /></span>
        </div>
        <div className="flex flex-1 items-center justify-between gap-2 px-1.5">
          <span className="flex min-w-0 items-center gap-1 text-[9px] font-semibold text-[#12224f]">
            <span className="size-3 shrink-0 rounded-full bg-[#7dd3fc]" />
            <Txt value={brand} p={pBar} skel="h-2 w-20" className="truncate" />
          </span>
          <NavSkel />
          <span className="flex items-center gap-1">
            <Langs locales={locales} p={pBar} chip="rounded-full border-sky-100 bg-[#e3f4fc] text-[#12224f]" />
            <span className="flex items-center rounded-full bg-[#12224f] px-2 py-0.5"><Sk className="h-1 w-8 text-white" /></span>
          </span>
        </div>
      </div>

      <div className="absolute flex flex-col justify-end overflow-hidden rounded-2xl bg-[#12224f] p-2 text-white" style={rect("hero")}>
        <div className="absolute -top-6 -right-4 size-28 rounded-full bg-[#7dd3fc]/20 blur-2xl" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0d1a3f] via-[#0d1a3f]/40 to-transparent" />
        <div className="relative flex min-w-0 flex-col gap-1">
          <span className="flex w-fit items-center gap-1 rounded-full border border-white/20 bg-white/10 px-1.5 py-0.5 text-[7px] text-white/90">
            <span className="size-1 rounded-full bg-[#7dd3fc]" />
            <Txt value={content.category} p={pHero} skel="h-1.5 w-12" />
          </span>
          <p className="text-[17px] leading-none font-semibold tracking-tight">
            <Txt value={brand} p={pHero} skel="h-3 w-36" />
            {content.category && <span className="block text-[#7dd3fc]"><Txt value={content.category} p={pHero} skel="h-3 w-24" /></span>}
          </p>
          <p className="max-w-[85%] text-[8px] leading-snug text-white/80"><Txt value={content.description} p={pHero} skel="h-1.5 w-full" /></p>
          <div className="flex items-center gap-1">
            <span className="flex items-center rounded-full bg-[#25d366] px-2 py-1"><Sk className="h-1 w-8 text-white" /></span>
            <span className="flex items-center rounded-full bg-white px-2 py-1"><Sk className="h-1 w-8 text-[#12224f]" /></span>
          </div>
        </div>
      </div>

      <div className="absolute grid grid-cols-3 gap-1.5" style={rect("cards")}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex min-h-0 flex-col gap-1 overflow-hidden rounded-xl border border-sky-100 bg-white p-1.5 shadow-sm">
            <span className="size-4 rounded-lg bg-[#e3f4fc]" />
            <ServiceTitle services={services} i={i} p={pCards} className="text-[9px] leading-tight font-semibold text-[#12224f]" />
            <Sk className="h-1 w-full" />
            <Sk className="h-1 w-2/3" />
          </div>
        ))}
      </div>

      <div className="absolute flex items-center justify-between gap-2 overflow-hidden rounded-xl border border-sky-100 bg-white p-2" style={rect("footer")}>
        <span className="flex min-w-0 flex-col gap-0.5 text-[9px] font-semibold text-[#12224f]"><Txt value={brand} p={pFooter} skel="h-2 w-16" /><Sk className="h-1 w-14" /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-[7px] text-[#12224f]">
          <Txt value={content.phone} p={pFooter} skel="h-1.5 w-16" />
          <Txt value={content.email} p={pFooter} skel="h-1.5 w-24" />
          <Txt value={content.address} p={pFooter} skel="h-1.5 w-32" className="truncate" />
        </span>
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#e3f4fc]"><Sk className="size-2" /></span>
      </div>
    </div>
  );
}

function RepairMock({ content, pBar, pHero, pCards, pFooter, brand, services, locales }: SectionProps) {
  return (
    <div className="absolute inset-0 bg-[#edf0f7] text-[#091842]">
      <div className="absolute flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-sm" style={rect("bar")}>
        <div className="flex h-[34%] items-center justify-between gap-2 bg-[#091842] px-1.5 text-[7px] text-white">
          <span className="flex min-w-0 items-center gap-1"><Sk className="h-1.5 w-20 text-white" /></span>
          <span className="flex shrink-0 items-center gap-1"><span className="size-1.5 rounded-full bg-[#ed1b2f]" /><Txt value={content.phone} p={pBar} skel="h-1.5 w-14" /></span>
        </div>
        <div className="flex flex-1 items-center justify-between gap-2 px-1.5">
          <span className="flex min-w-0 items-center gap-1 text-[10px] font-bold uppercase">
            <span className="size-3.5 shrink-0 rounded-sm bg-[#ed1b2f]" />
            <Txt value={brand} p={pBar} skel="h-2.5 w-20" className="truncate" />
          </span>
          <NavSkel />
          <span className="flex items-center gap-1">
            <Langs locales={locales} p={pBar} chip="border-neutral-200 bg-[#edf0f7] text-[#091842]" />
            <span className="flex items-center rounded-full bg-[#ed1b2f] px-2 py-0.5"><Sk className="h-1 w-8 text-white" /></span>
          </span>
        </div>
      </div>

      <div className="absolute flex flex-col justify-center gap-1 overflow-hidden rounded-2xl bg-[#091842] p-2 text-white" style={rect("hero")}>
        <div className="absolute -right-8 -bottom-8 size-24 rounded-full bg-[#ed1b2f]/25 blur-2xl" />
        <div className="relative flex min-w-0 flex-col gap-1">
          <p className="text-[16px] leading-[1.05] font-semibold tracking-tight">
            <Txt value={brand} p={pHero} skel="h-3 w-36" />
          </p>
          <p className="max-w-[85%] text-[8px] leading-snug text-white/80"><Txt value={content.description} p={pHero} skel="h-1.5 w-full" /></p>
          <span className="flex h-5 w-full max-w-[85%] items-center gap-1 rounded-full bg-white px-1.5 text-[#091842]">
            <span className="size-1.5 rounded-full bg-[#ed1b2f]" />
            <Txt value={content.category || services[0]} p={pHero} skel="h-1.5 w-20" className="min-w-0 flex-1 truncate text-[7px]" />
            <span className="flex items-center rounded-full bg-[#ed1b2f] px-1.5 py-0.5"><Sk className="h-1 w-6 text-white" /></span>
          </span>
          <span className="flex gap-1">{[0, 1, 2, 3].map((i) => <Sk key={i} className="h-1.5 w-10 text-white" />)}</span>
        </div>
      </div>

      <div className="absolute grid grid-cols-3 gap-1.5" style={rect("cards")}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex min-h-0 flex-col gap-1 overflow-hidden rounded-xl border border-[#edf0f7] bg-white p-1.5 shadow-sm">
            <span className="h-1 w-6 rounded-full bg-[#ed1b2f]" />
            <ServiceTitle services={services} i={i} p={pCards} className="text-[9px] leading-tight font-semibold text-[#091842]" />
            <Sk className="h-1 w-full" />
            <Sk className="h-1 w-2/3" />
          </div>
        ))}
      </div>

      <div className="absolute flex items-center justify-between gap-2 overflow-hidden rounded-xl bg-[#091842] p-2 text-white" style={rect("footer")}>
        <span className="flex min-w-0 flex-col gap-0.5 text-[9px] font-semibold"><Txt value={brand} p={pFooter} skel="h-2 w-16" /><Sk className="h-1 w-14 text-white" /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-[7px] text-white/80">
          <Txt value={content.phone} p={pFooter} skel="h-1.5 w-16" />
          <Txt value={content.email} p={pFooter} skel="h-1.5 w-24" />
          <Txt value={content.address} p={pFooter} skel="h-1.5 w-32" className="truncate" />
        </span>
        <span className="flex items-center gap-1"><Langs locales={locales} p={1} chip="border-white/20 bg-white/10 text-white" /></span>
      </div>
    </div>
  );
}

function GenericMock({ content, pBar, pHero, pCards, pFooter, brand, services, locales }: SectionProps) {
  return (
    <div className="absolute inset-0 bg-[#f6f6f4] text-neutral-900">
      <div className="absolute flex items-center justify-between gap-2 rounded-md border bg-white px-2" style={rect("bar")}>
        <span className="flex min-w-0 items-center gap-1 text-[9px] font-semibold"><span className="size-3 rounded-full bg-neutral-300" /><Txt value={brand} p={pBar} skel="h-2 w-16" /></span>
        <NavSkel />
        <Langs locales={locales} p={pBar} chip="border-neutral-200 bg-neutral-50 text-neutral-600" />
      </div>
      <div className="absolute flex flex-col justify-center gap-1.5 overflow-hidden rounded-md border bg-white p-2" style={rect("hero")}>
        <p className="text-[15px] font-semibold leading-tight"><Txt value={brand} p={pHero} skel="h-3 w-36" /></p>
        <p className="text-[8px] text-neutral-500"><Txt value={content.description} p={pHero} skel="h-1.5 w-full" /></p>
        <span className="flex w-fit items-center rounded bg-neutral-900 px-2 py-1"><Sk className="h-1 w-8 text-white" /></span>
      </div>
      <div className="absolute grid grid-cols-3 gap-1.5" style={rect("cards")}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex min-h-0 flex-col gap-1 overflow-hidden rounded-md border bg-white p-1.5">
            <ServiceTitle services={services} i={i} p={pCards} className="text-[9px] font-semibold" />
            <Sk className="h-1 w-full" /><Sk className="h-1 w-2/3" />
          </div>
        ))}
      </div>
      <div className="absolute flex items-center justify-between gap-2 overflow-hidden rounded-md bg-neutral-900 p-2 text-white" style={rect("footer")}>
        <Txt value={brand} p={pFooter} skel="h-2 w-16" className="text-[9px] font-semibold" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-[7px] text-white/80">
          <Txt value={content.phone} p={pFooter} skel="h-1.5 w-16" />
          <Txt value={content.email} p={pFooter} skel="h-1.5 w-24" />
          <Txt value={content.address} p={pFooter} skel="h-1.5 w-32" className="truncate" />
        </span>
      </div>
    </div>
  );
}
