import { t, type Key } from "@/lib/i18n-react";
import { BUILD_CURSORS, activeProgress, blocksFor, cardProgress, creatingPercent, cursorPointFor, cursorVisibleFor, fillCards, sectionProgress, stageFor, typedText, type BuildBlock, type BuildBlockId, type PreviewContent } from "@/lib/buildAnimation";

type Props = { states: { state: string; percent?: number; step?: string }[]; done: boolean; active?: boolean; template?: string | null; content?: PreviewContent };

/** The editor's preview side while a template installs: a live mock of the template's home page, driven by the real build percent/step and filled with the owner's own business details. */
export default function BuildPreview({ states, done, active = true, template, content = {} }: Props) {
  const percent = creatingPercent(states);
  const progress = activeProgress(states);
  const live = active && !done;
  const shownPercent = done || !active ? 100 : progress.percent;
  const activeStage = active ? stageFor(progress.step, progress.percent) : null;
  const { blocks } = blocksFor(template);
  const cursors = live && activeStage
    ? BUILD_CURSORS.filter((track) => cursorVisibleFor(track, activeStage)).map((track, i) => ({ track, point: cursorPointFor(track, activeStage, blocks, i) }))
    : [];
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
            <span className="ml-3 rounded px-1.5 py-0.5 text-[10px] font-medium leading-none whitespace-nowrap text-white" style={{ backgroundColor: track.color }}>
              {t(track.labelKey as Key)}
            </span>
          </div>
        ))}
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

type MockProps = { content: PreviewContent; percent: number };
type SectionProps = MockProps & {
  blocks: Record<BuildBlockId, BuildBlock>;
  pBar: number;
  pHero: number;
  pCards: number;
  pFooter: number;
  brand?: string;
  services: string[];
  locales: string[];
};

function MockPage({ template, content, percent }: MockProps & { template?: string | null }) {
  const { blocks } = blocksFor(template);
  const props: SectionProps = {
    content,
    percent,
    blocks,
    pBar: sectionProgress("bar", percent),
    pHero: sectionProgress("hero", percent),
    pCards: sectionProgress("cards", percent),
    pFooter: sectionProgress("footer", percent),
    brand: clean(content.brand) || undefined,
    services: (content.services ?? []).map(clean).filter(Boolean).slice(0, 3),
    locales: (content.locales ?? []).map((l) => l.toUpperCase()).slice(0, 5),
  };
  return (
    <div className="pointer-events-none absolute inset-0 select-none" aria-hidden="true">
      {template === "startup-template" ? <StartupMock {...props} /> : template === "dental-clinic-starter" ? <DentalMock {...props} /> : template === "repair-services-starter" ? <RepairMock {...props} /> : template === "astro-tailwind-business-starter" ? <AstroBusinessMock {...props} /> : <GenericMock {...props} />}
    </div>
  );
}

const NavRow = ({ items, p, className = "" }: { items: string[]; p: number; className?: string }) => (
  <span className={`flex items-center gap-2 ${className}`}>
    {items.map((item) => <Txt key={item} fallback={item} p={p} className="whitespace-nowrap" />)}
  </span>
);

function StartupMock({ content, blocks, pBar, pHero, pCards, pFooter, brand, services, locales }: SectionProps) {
  const cards = fillCards(services, [
    { title: "Visual editor", text: "Clients edit copy, prices and photos in fields that match the page they see." },
    { title: "Editorial workflow", text: "Drafts, previews and reviews for the people and agents writing the site." },
    { title: "Change requests", text: "Feedback pinned to the exact element on the preview." },
  ]);
  const sans = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  const serif = "Georgia, 'Times New Roman', serif";
  return (
    <div className="absolute inset-0 bg-[#f4f4f4] text-[#171717]" style={{ fontFamily: sans }}>
      <div className="absolute flex items-center justify-between gap-2 rounded-2xl border border-neutral-200 bg-white px-3 shadow-sm" style={rect(blocks, "bar")}>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="grid size-5 shrink-0 place-items-center rounded-[5px] bg-[#2f66f5]">
            <span className="block h-3 w-[2px] rotate-[35deg] bg-white" />
          </span>
          <Txt value={brand} fallback="Startup" p={pBar} className="truncate text-[14px] font-medium tracking-tight text-neutral-900" />
        </span>
        <NavRow items={["Product", "Use cases", "Resources", "Docs", "Pricing"]} p={pBar} className="hidden text-[8px] text-neutral-700 sm:flex" />
        <span className="flex items-center gap-2">
          <Langs locales={locales} fallback={["EN"]} p={pBar} chip="border-neutral-200 bg-neutral-50 text-neutral-600" />
          <span className="hidden text-[8px] font-medium text-neutral-700 sm:inline">Sign in</span>
          <span className="flex items-center rounded-lg bg-[#2f66f5] px-2 py-1 text-[8px] font-semibold text-white">
            <Txt fallback="Get started →" p={pBar} />
          </span>
        </span>
      </div>

      <div className="absolute grid grid-cols-[1.08fr_0.92fr] gap-3 overflow-hidden rounded-2xl bg-white p-4 shadow-[0_1px_5px_-4px_rgba(36,36,36,0.7),0_4px_8px_rgba(36,36,36,0.05)]" style={rect(blocks, "hero")}>
        <div className="flex min-w-0 flex-col justify-center gap-2">
          <span className="flex w-fit items-center gap-1 rounded-full border border-neutral-200 bg-white px-2 py-0.5 text-[7px] font-medium text-neutral-700">
            <span className="rounded-full bg-[#eef1ff] px-1 text-[6px] font-semibold text-neutral-900">New</span>
            <Txt fallback="Change requests on preview deployments" p={pHero} className="truncate" />
          </span>
          <p className="text-[22px] leading-[1.06] font-medium tracking-[-0.025em] text-[#242424]" style={{ fontFamily: serif }}>
            <Txt value={brand} fallback="Your agent built the site." p={pHero} className="block" />
            <Txt value={content.category} fallback="Now your team can run it." p={pHero} className="block" />
          </p>
          <p className="text-[9px] leading-[1.5] text-[#898989]">
            <Txt value={content.description} fallback="Shipping a website with code is cheap now. Handing it over isn’t. Startup gives clients, teammates and AI agents one dashboard to edit, review and publish." p={pHero} />
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="flex items-center gap-1 rounded-xl bg-[#2f66f5] px-2.5 py-1.5 text-[8px] font-semibold text-white">
              <Txt fallback="Connect your site, free →" p={pHero} />
            </span>
            <span className="flex items-center gap-1 rounded-xl border border-neutral-200 bg-white px-2.5 py-1.5 text-[8px] font-medium text-neutral-900">
              <span className="flex -space-x-1"><span className="size-2.5 rounded-full bg-[#f7f4ee] ring-1 ring-white" /><span className="size-2.5 rounded-full bg-[#e8e1d5] ring-1 ring-white" /></span>
              <Txt fallback="Set up with your agent →" p={pHero} />
            </span>
          </div>
          <Txt p={pHero} fallback="Free to explore · No migration · Works with your framework and host" className="text-[7px] text-[#898989]" />
        </div>

        <div className="flex min-h-0 min-w-0 flex-col gap-1.5">
          <span className="flex items-center gap-1.5">
            <span className="flex items-center gap-1 rounded-full bg-neutral-900 px-2 py-0.5 text-[7px] font-medium text-white">✦ <Txt fallback="AI Prompt" p={pHero} /></span>
            <Txt fallback="Set up Startup with one prompt" p={pHero} className="truncate text-[7px] text-neutral-400" />
          </span>
          <div className="flex items-center gap-1 rounded-full border border-neutral-200 bg-white p-0.5 text-[7px] font-medium text-neutral-500">
            <span className="flex-1 rounded-full bg-neutral-900 px-1.5 py-0.5 text-center text-white">Claude</span>
            <span className="flex-1 px-1.5 py-0.5 text-center">Codex</span>
            <span className="flex-1 px-1.5 py-0.5 text-center">OpenCode</span>
          </div>
          <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-neutral-200 bg-[#f8f9fa] p-1.5">
            <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-neutral-200 bg-white p-2">
              <p className="text-center text-[8px] font-semibold text-neutral-900">Set up Startup with one prompt</p>
              <div className="mt-1.5 min-h-0 flex-1 rounded-lg bg-[#f8f9fa] p-1.5 text-[7px] leading-relaxed text-neutral-600">
                <Txt p={pHero} fallback={"Set up Startup for this repository so my team can edit its content.\n\nUse the Startup MCP server to inspect the repository, then create the .startup configuration and commit it.\n\nKeep my existing framework, hosting and design."} className="whitespace-pre-line" />
                <span className="mt-0.5 block break-all font-medium text-[#2f66f5]">https://example.com/docs/install/</span>
              </div>
              <div className="mt-1.5 flex gap-1.5">
                <span className="flex items-center rounded-lg bg-[#2f66f5] px-2 py-1 text-[7px] font-semibold text-white"><Txt fallback="Copy prompt" p={pHero} /></span>
                <span className="flex items-center rounded-lg border border-neutral-200 bg-white px-2 py-1 text-[7px] font-medium text-neutral-800">Open in Claude</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute grid grid-cols-3 gap-2" style={rect(blocks, "cards")}>
        {cards.map((card, i) => {
          const p = cardProgress(i, cards.length, pCards);
          return (
            <div key={card.title.fallback} className="flex min-h-0 flex-col gap-1 overflow-hidden rounded-xl border border-neutral-200 bg-white p-2 shadow-sm">
              <span className="grid size-4 place-items-center rounded-lg bg-[#eef1ff]"><span className="size-1.5 rounded-full bg-[#2f66f5]" /></span>
              <Txt value={card.title.value} fallback={card.title.fallback} p={p} className="text-[10px] leading-tight font-semibold text-[#242424]" />
              <Txt fallback={card.text} p={p} className="text-[7.5px] leading-snug text-[#898989]" />
              <Txt fallback="Learn more →" p={p} className="mt-auto text-[7px] font-semibold text-[#2f66f5]" />
            </div>
          );
        })}
      </div>

      <div className="absolute rounded-2xl border border-[#e5e7eb] bg-[#f3f4f6] p-1" style={rect(blocks, "footer")}>
        <div className="flex h-full items-center gap-3 overflow-hidden rounded-xl bg-white px-3 py-1.5">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-center gap-1">
              <span className="grid size-3 place-items-center rounded-[3px] bg-[#2f66f5]"><span className="block h-2 w-[1.5px] rotate-[35deg] bg-white" /></span>
              <Txt value={brand} fallback="Startup" p={pFooter} className="truncate text-[10px] font-medium text-neutral-900" style={{ fontFamily: serif }} />
            </span>
            <Txt p={pFooter} fallback="Startup is the CMS for code-first and AI-built websites." className="text-[6.5px] leading-tight text-[#6b7280]" />
          </div>
          <span className="hidden min-w-0 flex-1 flex-col gap-0.5 text-[6.5px] text-[#6b7280] sm:flex">
            <Txt p={pFooter} fallback="Use cases" className="font-semibold text-[#111827]" />
            <Txt p={pFooter} fallback="Agencies · Freelancers · Startups" />
          </span>
          <span className="hidden min-w-0 flex-1 flex-col gap-0.5 text-[6.5px] text-[#6b7280] sm:flex">
            <Txt p={pFooter} fallback="Resources" className="font-semibold text-[#111827]" />
            <Txt p={pFooter} fallback="Blog · Prompt library · Glossary" />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5 text-[6.5px] text-[#6b7280]">
            <Txt value={content.phone} fallback="+1 555 010 0100" p={pFooter} />
            <Txt value={content.email} fallback="hello@startup.dev" p={pFooter} className="truncate" />
            <Txt value={content.address} fallback="123 Main Street, Springfield" p={pFooter} className="truncate" />
          </span>
          <Langs locales={locales} fallback={["EN"]} p={pFooter} chip="border-neutral-200 bg-neutral-50 text-neutral-600" />
        </div>
      </div>
    </div>
  );
}

function AstroBusinessMock({ content, blocks, pBar, pHero, pCards, pFooter, brand, services, locales }: SectionProps) {
  const cards = fillCards(services, [
    { title: "Consulting", text: "Advice that turns your goals into a clear plan." },
    { title: "Project management", text: "On time, on budget, with no surprises." },
    { title: "Support", text: "Help whenever you need it, after launch too." },
  ]);
  const font = "'Space Grotesk', 'Trebuchet MS', ui-sans-serif, system-ui, sans-serif";
  return (
    <div className="absolute inset-0 bg-white text-[#111111]" style={{ fontFamily: font }}>
      <div className="absolute flex flex-col" style={rect(blocks, "bar")}>
        <div className="flex h-[32%] items-center justify-between gap-2 bg-[#111111] px-2 text-[6.5px] text-white">
          <Txt p={pBar} fallback="Planning, delivery and support for growing businesses." className="truncate text-white/70" />
          <span className="flex shrink-0 items-center gap-2 text-white/85">
            <Txt value={content.phone} fallback="+1 555 010 0100" p={pBar} />
            <Txt value={content.email} fallback="hello@example.com" p={pBar} className="hidden sm:inline" />
          </span>
        </div>
        <div className="mx-[2.5%] flex min-h-0 flex-1 items-center justify-between gap-2 border border-neutral-200/80 bg-white px-2 shadow-[0_8px_25px_rgba(0,0,0,0.06)]">
          <span className="flex min-w-0 items-center gap-1 text-[12px] font-black tracking-[-0.04em] uppercase">
            <span className="size-2 shrink-0 bg-[#dd641e]" />
            <Txt value={brand} fallback="Acme Co." p={pBar} className="truncate" />
          </span>
          <NavRow items={["Home", "Company", "Services", "Blog", "Contact"]} p={pBar} className="hidden text-[7px] font-semibold text-neutral-800 sm:flex" />
          <span className="flex items-center gap-1.5">
            <Langs locales={locales} fallback={["EN"]} p={pBar} chip="border-neutral-200 bg-neutral-50 text-neutral-600" />
            <span className="flex items-center bg-[#dd641e] px-2 py-1 text-[7px] font-black tracking-wider uppercase text-white"><Txt fallback="Get a quote" p={pBar} /></span>
          </span>
        </div>
      </div>

      <div className="absolute grid grid-cols-[1.35fr_1fr] gap-3 overflow-hidden border border-neutral-300 bg-white p-3 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.08)]" style={{ ...rect(blocks, "hero"), backgroundImage: "radial-gradient(#e5e5e5 1px, transparent 1px)", backgroundSize: "12px 12px" }}>
        <div className="flex min-w-0 flex-col justify-center gap-2">
          <span className="flex w-fit items-center gap-1 border border-neutral-300 bg-neutral-100 px-2 py-0.5 text-[6.5px] font-black tracking-[0.14em] uppercase">
            <span className="size-1 rounded-full bg-[#dd641e]" />
            <Txt value={content.category} fallback="Consulting · Projects · Support" p={pHero} />
          </span>
          <p className="text-[24px] leading-[1.02] font-black tracking-[-0.03em] uppercase">
            <Txt value={brand} fallback="We help your business" p={pHero} className="block" />
            <Txt value={content.category} fallback="grow with confidence" p={pHero} className="block text-[#dd641e]" />
          </p>
          <p className="max-w-[95%] text-[8.5px] leading-relaxed font-medium text-neutral-700">
            <Txt value={content.description} fallback="A small team with big experience. We plan, deliver and support the projects that move your business forward, on time and on budget." p={pHero} />
          </p>
          <div className="flex flex-wrap items-center gap-1 text-[6.5px] font-bold text-black">
            {["Free first consultation", "Fixed, transparent pricing", "Support after launch"].map((h) => (
              <span key={h} className="inline-flex items-center gap-1 border border-neutral-300 bg-neutral-50 px-1.5 py-0.5">
                <span className="size-1.5 rounded-full bg-[#dd641e]" /><Txt fallback={h} p={pHero} />
              </span>
            ))}
          </div>
          <div className="grid max-w-[85%] grid-cols-3 gap-2 border-y border-neutral-200 py-1.5">
            {[["12+", "Years of experience"], ["850+", "Projects delivered"], ["98%", "Happy clients"]].map(([v, l], i) => (
              <div key={v} className={i > 0 ? "border-l border-neutral-200 pl-2" : ""}>
                <strong className={`block text-[14px] font-black tracking-tight ${i === 2 ? "text-[#dd641e]" : "text-black"}`}>{v}</strong>
                <span className="text-[6px] font-bold tracking-wider text-neutral-600 uppercase">{l}</span>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="flex items-center bg-[#dd641e] px-2.5 py-1.5 text-[7px] font-black tracking-wider uppercase text-white"><Txt fallback="Get a free quote →" p={pHero} /></span>
            <span className="flex items-center border-2 border-black px-2.5 py-1 text-[7px] font-black tracking-wider uppercase"><Txt fallback="Ask on WhatsApp →" p={pHero} /></span>
          </div>
        </div>

        <div className="flex min-h-0 flex-col border border-neutral-300 bg-white p-2 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.18)]">
          <span className="flex items-center justify-between border-b border-neutral-200 pb-1 text-[6.5px] font-black tracking-[0.14em] uppercase">
            <span className="flex items-center gap-1"><span className="size-1.5 bg-[#dd641e]" /><Txt fallback="How we work" p={pHero} /></span>
            <span className="border border-[#dd641e]/30 bg-[#dd641e]/10 px-1.5 py-0.5 font-mono text-[#dd641e]"><Txt fallback="On track" p={pHero} /></span>
          </span>
          <div className="relative mt-1.5 min-h-0 flex-1 overflow-hidden bg-[#1b2631]" style={{ backgroundImage: "linear-gradient(135deg,#1b2631 0%,#263238 55%,rgba(221,100,30,0.55) 100%)" }}>
            <div className="absolute -right-4 -bottom-6 size-24 rounded-full bg-[#dd641e]/30 blur-xl" />
            <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/40 to-transparent" />
          </div>
          <div className="mt-1.5 grid grid-cols-4 gap-1">
            {[["01", "Discovery"], ["02", "Plan"], ["03", "Delivery"], ["04", "Support"]].map(([n, title], i) => (
              <span key={n} className={`border p-1 text-[6px] font-bold ${i === 0 ? "border-[#dd641e] bg-[#dd641e]/5 text-black" : "border-neutral-200 text-neutral-600"}`}>
                <span className="block font-mono text-[#dd641e]">{n}</span>
                <Txt fallback={title} p={pHero} className="line-clamp-1" />
              </span>
            ))}
          </div>
          <p className="mt-1.5 flex items-center gap-1 border border-neutral-200 bg-neutral-50 px-1.5 py-1 text-[6.5px] text-neutral-700">
            <span className="size-1.5 shrink-0 rounded-full bg-[#dd641e]" />
            <span className="line-clamp-1"><strong className="text-black">01. Discovery:</strong> <Txt fallback="We listen, ask questions and understand your goals." p={pHero} /></span>
          </p>
        </div>
      </div>

      <div className="absolute grid grid-cols-3 gap-2" style={rect(blocks, "cards")}>
        {cards.map((card, i) => {
          const p = cardProgress(i, cards.length, pCards);
          return (
            <div key={card.title.fallback} className="flex min-h-0 flex-col gap-1 overflow-hidden border border-neutral-200 border-t-2 border-t-[#dd641e] bg-white p-1.5">
              <div className="h-1/3 min-h-0 bg-[#f1f1f1]" style={{ backgroundImage: "linear-gradient(135deg,#f5f5f5 0%,#e5e5e5 60%,rgba(221,100,30,0.25) 100%)" }} />
              <Txt value={card.title.value} fallback={card.title.fallback} p={p} className="text-[9px] leading-tight font-black uppercase" />
              <Txt fallback={card.text} p={p} className="text-[6.5px] leading-snug text-neutral-600" />
              <Txt fallback="Learn more →" p={p} className="mt-auto text-[6.5px] font-black tracking-wider text-[#dd641e] uppercase" />
            </div>
          );
        })}
      </div>

      <div className="absolute flex items-start justify-between gap-3 overflow-hidden bg-[#111111] p-2 text-white" style={rect(blocks, "footer")}>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-1 text-[10px] font-black uppercase"><span className="size-2 bg-[#dd641e]" /><Txt value={brand} fallback="Acme Co." p={pFooter} /></span>
          <Txt p={pFooter} fallback="Planning, building and supporting projects that move businesses forward." className="max-w-[22ch] text-[6px] leading-tight text-white/60" />
        </span>
        <span className="hidden min-w-0 flex-col gap-0.5 text-[6px] text-white/65 sm:flex">
          <Txt fallback="Services" p={pFooter} className="font-black tracking-wider text-[#dd641e] uppercase" />
          <Txt fallback="Consulting · Project management · Support" p={pFooter} />
        </span>
        <span className="hidden min-w-0 flex-col gap-0.5 text-[6px] text-white/65 sm:flex">
          <Txt fallback="Company" p={pFooter} className="font-black tracking-wider text-[#dd641e] uppercase" />
          <Txt fallback="Home · About us · Services · Blog · Contact" p={pFooter} />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5 text-[6px] text-white/75">
          <Txt value={content.phone} fallback="+1 555 010 0100" p={pFooter} />
          <Txt value={content.email} fallback="hello@example.com" p={pFooter} className="truncate" />
          <Txt value={content.address} fallback="123 Main Street, Springfield" p={pFooter} className="truncate" />
        </span>
        <Langs locales={locales} fallback={["EN"]} p={pFooter} chip="rounded-none border-white/20 bg-white/10 text-white" />
      </div>
    </div>
  );
}

function DentalMock({ content, blocks, pBar, pHero, pCards, pFooter, brand, services, locales }: SectionProps) {
  const cards = fillCards(services, [
    { title: "Implantology", text: "Titanium implants replace missing tooth roots and restore function, comfort and appearance." },
    { title: "All-on-Four", text: "A fixed full-arch prosthesis on four implants for patients with missing teeth or low bone volume." },
    { title: "Smile design", text: "Aesthetic planning that combines veneers, whitening and gum contouring around your face." },
  ]);
  const font = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif";
  return (
    <div className="absolute inset-0 bg-[#f7fbfd] text-[#333a45]" style={{ fontFamily: font }}>
      <div className="absolute flex flex-col overflow-hidden border-b border-[#dcecf5] bg-white shadow-[0_10px_30px_-20px_rgba(18,34,79,0.35)]" style={rect(blocks, "bar")}>
        <div className="flex h-[30%] items-center justify-between gap-2 bg-[#12224f] px-2 text-[6.5px] text-white/80">
          <span className="flex min-w-0 items-center gap-1"><span className="size-1.5 shrink-0 rounded-full bg-[#7dd3fc]" /><Txt value={content.address} fallback="Rumeli Caddesi No: 71 Kat: 4, Şişli, Istanbul" p={pBar} className="truncate" /></span>
          <span className="hidden shrink-0 items-center gap-1 sm:flex"><span className="size-1.5 rounded-full bg-[#7dd3fc]" /><Txt fallback="Weekdays 10:00–18:00 · Saturday 11:00–15:00" p={pBar} /></span>
          <span className="flex shrink-0 items-center gap-1 font-medium text-white"><span className="size-1.5 rounded-full bg-[#7dd3fc]" /><Txt value={content.phone} fallback="+90 531 916 77 91" p={pBar} /></span>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-between gap-2 px-2">
          <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[#12224f]">
            <span className="grid size-4 shrink-0 place-items-center rounded-lg bg-[#12224f]"><span className="size-2 rounded-full bg-[#7dd3fc]" /></span>
            <Txt value={brand} fallback="Istanbul Dental Center" p={pBar} className="truncate" />
          </span>
          <NavRow items={["About", "Treatments", "Why Istanbul", "Videos", "Blog"]} p={pBar} className="hidden text-[7.5px] font-medium text-[#333a45] sm:flex" />
          <span className="flex items-center gap-1.5">
            <Langs locales={locales} fallback={["EN", "TR"]} p={pBar} chip="rounded-full border-[#dcecf5] bg-[#e3f4fc] text-[#12224f]" />
            <span className="flex items-center rounded-xl bg-[#e3f4fc] px-2 py-1 text-[7px] font-semibold text-[#12224f]"><Txt fallback="Ask AI" p={pBar} /></span>
            <span className="flex items-center rounded-xl bg-[#12224f] px-2 py-1 text-[7px] font-semibold text-white"><Txt fallback="Book an appointment" p={pBar} /></span>
          </span>
        </div>
      </div>

      <div className="absolute flex flex-col justify-end overflow-hidden rounded-[22px] bg-[#12224f] p-3 text-white" style={{ ...rect(blocks, "hero"), backgroundImage: "linear-gradient(135deg,#1e3a6b 0%,#16305f 38%,#12224f 68%,#0d1a3f 100%)" }}>
        <div className="absolute -top-8 -right-6 size-32 rounded-full bg-[#7dd3fc]/25 blur-2xl" />
        <div className="absolute top-6 left-1/3 size-24 rounded-full bg-[#e3f4fc]/15 blur-2xl" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0d1a3f] via-[#0d1a3f]/35 to-transparent" />
        <div className="relative grid grid-cols-[1.1fr_0.9fr] items-end gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="flex w-fit items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[6.5px] font-medium text-white/90 backdrop-blur">
              <span className="size-1 rounded-full bg-[#7dd3fc]" />
              <Txt value={content.category} fallback="The Smile Architects · Nişantaşı, Istanbul" p={pHero} />
            </span>
            <p className="text-[25px] leading-[1.02] font-semibold tracking-[-0.035em]">
              <Txt value={brand} fallback="A Sandallı signature" p={pHero} className="block" />
              <Txt value={content.category} fallback="in your smile" p={pHero} className="block text-[#7dd3fc]" />
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-[8px] leading-relaxed text-white/80">
              <Txt value={content.description} fallback="From implantology to smile design, from paediatric dentistry to surgery. Three professors from the Sandallı family plan your treatment together, backed by 60 years of academic and clinical experience." p={pHero} />
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="flex items-center gap-1 rounded-xl bg-[#22c55e] px-2.5 py-1.5 text-[7px] font-semibold text-white"><Txt fallback="Chat on WhatsApp" p={pHero} /></span>
              <span className="flex items-center rounded-xl border border-white/20 bg-white px-2.5 py-1.5 text-[7px] font-semibold text-[#12224f]"><Txt fallback="Ask AI" p={pHero} /></span>
            </div>
            <div className="flex items-center gap-1.5 text-[6.5px] text-white/75">
              <span className="grid size-4 place-items-center rounded-full bg-white text-[6px] font-bold text-[#12224f]">G</span>
              <span className="text-[8px] font-semibold text-white">4.9</span>
              <span className="tracking-widest text-[#f5c542]">★★★★★</span>
              <Txt fallback="1,300+ real Google reviews" p={pHero} />
            </div>
          </div>
        </div>
      </div>

      <div className="absolute grid grid-cols-3 gap-2" style={rect(blocks, "cards")}>
        {cards.map((card, i) => {
          const p = cardProgress(i, cards.length, pCards);
          return (
            <div key={card.title.fallback} className="flex min-h-0 flex-col gap-1 overflow-hidden rounded-xl border border-[#dcecf5] bg-white p-1.5 shadow-sm">
              <span className="grid size-4 shrink-0 place-items-center rounded-lg bg-[#e3f4fc]"><span className="size-1.5 rounded-full bg-[#38bdf8]" /></span>
              <Txt value={card.title.value} fallback={card.title.fallback} p={p} className="text-[9px] leading-tight font-semibold text-[#12224f]" />
              <Txt fallback={card.text} p={p} className="line-clamp-2 text-[6.5px] leading-snug text-[#333a45]/70" />
            </div>
          );
        })}
      </div>

      <div className="absolute rounded-xl border border-[#dcecf5] bg-white p-2" style={rect(blocks, "footer")}>
        <div className="flex h-full items-center gap-2 overflow-hidden">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-center gap-1 text-[9px] font-semibold text-[#12224f]">
              <span className="grid size-3 place-items-center rounded-md bg-[#12224f]"><span className="size-1.5 rounded-full bg-[#7dd3fc]" /></span>
              <Txt value={brand} fallback="Istanbul Dental Center" p={pFooter} className="truncate" />
            </span>
            <Txt p={pFooter} fallback="Istanbul Dental Center brings together four professors, three specialist dentists and a 30-person team in Nişantaşı, Istanbul." className="line-clamp-2 text-[6px] leading-tight text-[#333a45]/65" />
          </div>
          <span className="hidden min-w-0 flex-col gap-0.5 text-[6px] text-[#333a45]/70 sm:flex">
            <Txt fallback="Treatments" p={pFooter} className="font-semibold text-[#12224f]" />
            <Txt fallback="Implantology · All-on-Four · Smile design" p={pFooter} />
          </span>
          <span className="hidden min-w-0 flex-col gap-0.5 text-[6px] text-[#333a45]/70 sm:flex">
            <Txt fallback="Clinic" p={pFooter} className="font-semibold text-[#12224f]" />
            <Txt fallback="About us · Our professors · Videos · Blog" p={pFooter} />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5 text-[6px] text-[#12224f]">
            <Txt value={content.phone} fallback="+90 531 916 77 91" p={pFooter} />
            <Txt value={content.email} fallback="info@istanbuldentalcenter.com" p={pFooter} className="truncate" />
            <Txt value={content.address} fallback="Rumeli Caddesi No: 71 Kat: 4, Şişli, Istanbul" p={pFooter} className="truncate" />
          </span>
          <Langs locales={locales} fallback={["EN", "TR"]} p={pFooter} chip="rounded-full border-[#dcecf5] bg-[#e3f4fc] text-[#12224f]" />
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#e3f4fc]"><span className="size-2 rounded-full bg-[#22c55e]" /></span>
        </div>
      </div>
    </div>
  );
}

function RepairMock({ content, blocks, pBar, pHero, pCards, pFooter, brand, services, locales }: SectionProps) {
  const cards = fillCards(services, [
    { title: "Plumbing", text: "Avoid leaks and water damage with plumbing repairs and installations completed right, first time." },
    { title: "Heating", text: "Don't let unreliable central heating leave you without heating or hot water. We're on hand 24/7." },
    { title: "Electrics", text: "With NICEIC-approved electricians available 24/7, trust us to provide safe, compliant electrical works." },
  ]);
  const font = "Figtree, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
  return (
    <div className="absolute inset-0 bg-[#edf0f7] text-[#212529]" style={{ fontFamily: font }}>
      <div className="absolute flex flex-col overflow-hidden bg-white shadow-sm" style={rect(blocks, "bar")}>
        <div className="flex h-[42%] items-center gap-2 px-2">
          <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-bold tracking-tight text-[#091842]">
            <span className="grid size-4 shrink-0 place-items-center rounded-[4px] bg-[#ed1b2f]"><span className="size-1.5 rounded-full bg-white" /></span>
            <Txt value={brand} fallback="Meridian Plumbers" p={pBar} className="truncate" />
          </span>
          <Txt p={pBar} fallback="London's trusted repair and maintenance team." className="hidden truncate text-[7px] text-[#656d85] lg:inline" />
          <span className="ml-auto flex shrink-0 items-center gap-1.5">
            <Langs locales={locales} fallback={["EN", "TR"]} p={pBar} chip="border-transparent bg-[#edf0f7] text-[#091842]" />
            <span className="flex items-center rounded-full bg-[#091842] px-2.5 py-1 text-[7px] font-semibold text-white"><Txt fallback="24hrs & emergencies" p={pBar} /></span>
            <span className="flex items-center gap-1 rounded-full bg-[#ed1b2f] py-0.5 pr-2 pl-0.5 text-[7px] font-semibold text-white">
              <span className="grid size-3 place-items-center rounded-full bg-white text-[7px] text-[#ed1b2f]">☎</span>
              <Txt value={content.phone} fallback="020 7946 0958" p={pBar} />
            </span>
          </span>
        </div>
        <div className="flex h-[26%] items-center justify-between gap-2 border-t border-[#d9dde8] px-2 text-[6.5px] font-semibold text-[#212529]">
          <NavRow items={["Emergency Repairs", "Repairs & Installations", "Renovations", "Landlords", "Commercial", "About us", "All Trades"]} p={pBar} className="overflow-hidden" />
        </div>
        <div className="flex h-[32%] items-center gap-2 bg-[#091842] px-2 text-[6.5px] text-white">
          <Txt p={pBar} fallback="10% off bathroom installations." className="shrink-0 font-semibold" />
          <Txt p={pBar} fallback="Book your bathroom refit before the end of the month" className="truncate text-white/75" />
          <span className="ml-auto shrink-0 rounded-full bg-white px-2 py-0.5 text-[6px] font-semibold text-[#091842]">Book now →</span>
        </div>
      </div>

      <div className="absolute flex flex-col justify-center overflow-hidden rounded-[22px] bg-[#091842] p-3 text-white" style={{ ...rect(blocks, "hero"), backgroundImage: "radial-gradient(circle at 82% 30%, rgba(237,27,47,0.35) 0%, transparent 45%), linear-gradient(105deg,#091842 0%,#101f58 48%,#28348a 100%)" }}>
        <div className="absolute top-3 right-4 size-16 rounded-full border-[6px] border-white/10" />
        <div className="relative flex max-w-[72%] min-w-0 flex-col gap-1.5">
          <p className="text-[23px] leading-[1.04] font-semibold tracking-tight">
            <Txt value={brand} fallback="Meridian Plumbers." p={pHero} className="block" />
            <Txt value={content.category} fallback="Built for London." p={pHero} className="block" />
          </p>
          <p className="text-[8px] leading-relaxed text-white/80">
            <Txt value={content.description} fallback="Heating, plumbing, electrics, drainage, carpentry, roofing and more." p={pHero} />
          </p>
          <span className="flex h-6 w-full max-w-[92%] items-center gap-1.5 rounded-full bg-white pr-1 pl-2 text-[#091842]">
            <span className="shrink-0 text-[6.5px] text-[#656d85]">I need help with</span>
            <Txt value={content.category || services[0]} fallback="air conditioning" p={pHero} className="min-w-0 flex-1 truncate text-[7px] font-semibold text-[#091842]" />
            <span className="flex shrink-0 items-center rounded-full bg-[#ed1b2f] px-2 py-1 text-[6.5px] font-semibold text-white"><Txt fallback="Request a booking" p={pHero} /></span>
          </span>
          <span className="flex flex-wrap gap-2 text-[6.5px] text-white/80">
            {["1hr Response Time*", "24/7 Availability", "Over 45 Years' Experience", "All Trades, Under One Roof"].map((f) => <Txt key={f} fallback={f} p={pHero} />)}
          </span>
        </div>
      </div>

      <div className="absolute grid grid-cols-3 gap-2" style={rect(blocks, "cards")}>
        {cards.map((card, i) => {
          const p = cardProgress(i, cards.length, pCards);
          return (
            <div key={card.title.fallback} className="flex min-h-0 flex-col gap-1 overflow-hidden rounded-2xl border border-[#d9dde8] bg-white p-2 shadow-sm">
              <span className="h-0.5 w-5 shrink-0 rounded-full bg-[#ed1b2f]" />
              <Txt value={card.title.value} fallback={card.title.fallback} p={p} className="text-[10px] leading-tight font-bold text-[#212529]" />
              <Txt fallback={card.text} p={p} className="line-clamp-2 text-[6.5px] leading-snug text-[#656d85]" />
              <span className="mt-auto flex items-center gap-1 text-[7px] font-bold text-[#091842]">
                <Txt fallback={`Explore ${card.title.fallback}`} p={p} className="truncate" />
                <span className="grid size-3 shrink-0 place-items-center rounded-full bg-[#28348a] text-[6px] text-white">↗</span>
              </span>
            </div>
          );
        })}
      </div>

      <div className="absolute flex items-start gap-3 overflow-hidden rounded-t-2xl bg-[#071843] p-2 text-white" style={rect(blocks, "footer")}>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Txt p={pFooter} fallback="Sign up to get the latest news, updates and special offers" className="max-w-[26ch] text-[7.5px] leading-tight font-semibold" />
          <span className="flex h-4 w-full max-w-[150px] items-center rounded-full border border-white/25 pr-0.5 pl-1.5 text-[6px] text-white/55">
            <span className="flex-1">Email address</span>
            <span className="flex items-center rounded-full bg-[#ed1b2f] px-2 py-0.5 text-[6px] font-semibold text-white"><Txt fallback="Subscribe" p={pFooter} /></span>
          </span>
          <span className="flex items-center gap-1 text-[8px] font-semibold">
            <span className="grid size-3.5 place-items-center rounded-full bg-white text-[6px] text-[#ed1b2f]">☎</span>
            <Txt value={content.phone} fallback="020 7946 0958" p={pFooter} />
          </span>
        </div>
        <span className="hidden min-w-0 flex-col gap-0.5 text-[6px] text-white/65 sm:flex">
          <Txt fallback="Emergency Repairs" p={pFooter} className="font-semibold text-white" />
          <Txt fallback="Emergency plumber · Emergency heating · Blocked drains" p={pFooter} />
        </span>
        <span className="hidden min-w-0 flex-col gap-0.5 text-[6px] text-white/65 sm:flex">
          <Txt fallback="Our Services" p={pFooter} className="font-semibold text-white" />
          <Txt fallback="Plumbing · Heating · Electrics · Drainage · Roofing" p={pFooter} />
        </span>
        <span className="hidden min-w-0 flex-col gap-0.5 text-[6px] text-white/65 md:flex">
          <Txt fallback="Useful Links" p={pFooter} className="font-semibold text-white" />
          <Txt fallback="Contact Us · About Us · News and Updates · Locations" p={pFooter} />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5 text-[6px] text-white/75">
          <Txt value={content.email} fallback="hello@meridianplumbers.co.uk" p={pFooter} className="truncate" />
          <Txt value={content.address} fallback="12 Vauxhall Bridge Road, London SW1V 1AA" p={pFooter} className="truncate" />
          <Langs locales={locales} fallback={["EN", "TR"]} p={pFooter} chip="border-white/20 bg-white/10 text-white" />
        </span>
      </div>
    </div>
  );
}

function GenericMock({ content, blocks, pBar, pHero, pCards, pFooter, brand, services, locales }: SectionProps) {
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
