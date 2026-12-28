/**
 * Gitupcms Marketing agents: the check's findings split into jobs (SEO fixes, GEO, images …), shown as folders. Each is a
 * skill (`skills/<id>/SKILL.md`) its fixes follow. A folder opens
 * on hover; drag to reorder, or onto Archived to pause it (its issues leave Overview). Click one for its issues.
 */
import { useEffect, useId, useState, type DragEvent, type ReactNode } from "react";
import { Accessibility, Activity, Archive, ArchiveRestore, BookOpen, ChevronDown, ChevronLeft, ClipboardCheck, Gauge, GripVertical, Image as ImageIcon, Link2, Loader2, Search, ShieldCheck, Sparkles, Target, Type, Zap } from "lucide-react";
import { button, tabList, tabTrigger } from "@/components/ui/island";
import type { Finding, Severity } from "@/lib/seo/checks";
import { SKILLS } from "@/lib/seo/skillfiles";
import { insightsFor, type PsInsight } from "@/lib/seo/pagespeed";
import { followSkill, isSpeedSkill, skillPath, type SkillId } from "@/lib/seo/skills";
import type { Change, Run } from "@/lib/seo/store";
import { t, type Key } from "@/lib/i18n-react";
import { card, groupsOf, KIND, path, SEVERITY, when, where } from "./shared";

/** `nameKey`/`aboutKey` are resolved with `t()` at render; `improve` is the prompt sent to the AI, kept in English. */
export type Agent = { id: SkillId; nameKey: Key; icon: typeof Type; aboutKey: Key; match: (f: Finding) => boolean; kinds: Change["kind"][]; improve: string };

export const AGENTS: Agent[] = [
  { id: "seo", nameKey: "seo.agent.seo", icon: Type, aboutKey: "seo.agent.seo.about", match: (f) => f.category === "meta" || (f.category === "content" && f.code !== "img-alt"), kinds: ["title", "description"], improve: "Fix every title, description and content issue." },
  { id: "geo", nameKey: "seo.agent.geo", icon: Sparkles, aboutKey: "seo.agent.geo.about", match: (f) => f.code === "llms-missing" || f.category === "schema", kinds: ["llms", "schema"], improve: "Make the site easy for AI assistants to cite: write llms.txt and add structured data to every page." },
  { id: "images", nameKey: "seo.agent.images", icon: ImageIcon, aboutKey: "seo.agent.images.about", match: (f) => f.code === "img-alt" || f.category === "social", kinds: ["alt", "ogImage"], improve: "Write alt text for images that have none, and add share images where the page has a picture." },
  { id: "keywords", nameKey: "seo.agent.keywords", icon: Target, aboutKey: "seo.agent.keywords.about", match: (f) => f.category === "keywords", kinds: ["keyword"], improve: "Suggest a focus keyword for each page, then use it in its title and description." },
  { id: "links", nameKey: "seo.agent.links", icon: Link2, aboutKey: "seo.agent.links.about", match: (f) => f.category === "links", kinds: ["redirect"], improve: "Fix broken links with redirects." },
  { id: "indexing", nameKey: "seo.agent.indexing", icon: Search, aboutKey: "seo.agent.indexing.about", match: (f) => f.category === "indexing" && f.code !== "llms-missing", kinds: ["sitemap", "robots"], improve: "Fix the indexing issues: sitemap, robots.txt, canonical and noindex." },
  // Their issues come from the last PageSpeed scan, not the site check; their folders open the PageSpeed section.
  ...([
    ["pagespeed", "seo.sec.pagespeed", Gauge],
    ["performance", "seo.ps.performance", Zap],
    ["core-web-vitals", "seo.agent.vitals", Activity],
    ["accessibility", "seo.ps.accessibility", Accessibility],
    ["best-practices", "seo.ps.bestPractices", ShieldCheck],
    ["web-quality-audit", "seo.agent.audit", ClipboardCheck],
  ] as const).map(([id, nameKey, icon]): Agent => ({ id, nameKey, icon, aboutKey: "seo.ps.intro", match: () => false, kinds: [], improve: "" })),
];

/** The skill an agent follows, folded. */
export const SkillCard = ({ id }: { id: SkillId }) => (
  <details className={`${card} group`}>
    <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm">
      <BookOpen className="text-muted-foreground size-4 shrink-0" />
      <span className="font-medium">{t("seo.skill")}</span>
      <span className="text-muted-foreground min-w-0 flex-1 truncate font-mono text-xs">{skillPath(id)}</span>
      <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-180" />
    </summary>
    <pre className="text-muted-foreground max-h-96 overflow-auto border-t px-4 py-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">{SKILLS[id].body}</pre>
  </details>
);

/** Order and archived agents, per site. shortcut: kept in this browser (localStorage), move to the site's SEO settings if teams need one layout. */
export const useAgents = (key: string) => {
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "") as { order: string[]; archived: string[] };
    } catch {
      return { order: [], archived: [] };
    }
  };
  const [v, setV] = useState(read);
  useEffect(() => localStorage.setItem(key, JSON.stringify(v)), [key, v]);
  const ids = [...v.order.filter((id) => AGENTS.some((a) => a.id === id)), ...AGENTS.map((a) => a.id).filter((id) => !v.order.includes(id))];
  const byId = (id: string) => AGENTS.find((a) => a.id === id)!;
  return {
    active: ids.filter((id) => !v.archived.includes(id)).map(byId),
    archived: ids.filter((id) => v.archived.includes(id)).map(byId),
    /** Puts `id` before `before` (null: at the end) and un-archives it. */
    move: (id: string, before: string | null) => {
      const rest = ids.filter((x) => x !== id);
      const at = before ? rest.indexOf(before) : -1;
      setV({ order: at < 0 ? [...rest, id] : [...rest.slice(0, at), id, ...rest.slice(at)], archived: v.archived.filter((x) => x !== id) });
    },
    archive: (id: string, on = true) => setV({ order: ids, archived: on ? [...new Set([...v.archived, id])] : v.archived.filter((x) => x !== id) }),
  };
};
export type Agents = ReturnType<typeof useAgents>;

const EASE = "duration-300 ease-[cubic-bezier(.3,1.3,.5,1)] motion-reduce:transition-none";
const OPEN = "group-hover/tile:[transform:skewX(-16deg)_scaleY(.74)] group-data-[open=true]/tile:[transform:skewX(-16deg)_scaleY(.74)]";

/** A folder that opens (front flap tilts, a sheet lifts) on hover or when `data-open` is set on its tile. */
function Folder({ icon, muted = false, children }: { icon: ReactNode; muted?: boolean; children?: ReactNode }) {
  const id = useId().replace(/[^\w-]/g, "");
  const [back, front] = muted ? ["#a8a29e", "#d6d3d1"] : ["#3f8fd6", "#7cc2f6"];
  return (
    <div className={`relative mb-1 h-10 w-12 shrink-0 transition-transform group-hover/tile:-translate-y-[3px] ${EASE}`}>
      <svg viewBox="0 0 68 56" className="h-10 w-12 overflow-visible drop-shadow-[0_1px_1px_rgba(0,0,0,0.08)]" aria-hidden>
        <defs>
          <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={back} stopOpacity=".9" /><stop offset="1" stopColor={back} /></linearGradient>
          <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={front} /><stop offset="1" stopColor={back} stopOpacity=".85" /></linearGradient>
        </defs>
        <path d="M3 9a4 4 0 0 1 4-4h17.5a4 4 0 0 1 2.8 1.2L31 10h30a4 4 0 0 1 4 4v33a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" fill={`url(#${id}b)`} />
        <rect x="10" y="9" width="48" height="30" rx="2" className={`fill-white transition-transform [transform-box:fill-box] [transform-origin:50%_100%] [transform:translateY(9px)] dark:fill-[hsl(240_5%_84%)] group-hover/tile:[transform:translateY(-2px)_rotate(-3deg)] group-data-[open=true]/tile:[transform:translateY(-2px)_rotate(-3deg)] ${EASE}`} />
        <g className={`transition-transform [transform-box:fill-box] [transform-origin:50%_100%] ${OPEN} ${EASE}`}>
          <path d="M3 19a4 4 0 0 1 4-4h54a4 4 0 0 1 4 4v29a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" fill={`url(#${id}f)`} />
          <path d="M7 15h54a4 4 0 0 1 4 4v1H3v-1a4 4 0 0 1 4-4z" fill="#fff" opacity="0.35" />
        </g>
      </svg>
      <span aria-hidden className={`pointer-events-none absolute top-[11px] left-[2px] h-[26px] w-[44px] origin-bottom transition-transform ${OPEN} ${EASE}`}>
        <span className="absolute top-[6px] left-[14px] flex size-4 items-center justify-center rounded-[4px] bg-white/90 text-neutral-800 [&_svg]:size-2.5">{icon}</span>
      </span>
      {children}
    </div>
  );
}

const Badge = ({ n }: { n: number }) => <span aria-hidden className="bg-foreground text-background absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums">{n}</span>;

/** The folders row (top of Overview). */
export function AgentGrid({ run, agents, insights, onOpen }: { run: Run; agents: Agents; /** The last PageSpeed scan's, null: none yet. */ insights: PsInsight[] | null; onOpen: (id: SkillId) => void }) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const speed = (id: SkillId) => (insights && isSpeedSkill(id) ? insightsFor(id, insights) : null);
  const open = (a: Agent) => (isSpeedSkill(a.id) ? (speed(a.id)?.length ?? 0) : run.findings.filter(a.match).length);
  const unknown = (a: Agent) => isSpeedSkill(a.id) && !speed(a.id);
  const end = () => (setDrag(null), setOver(null));
  const target = (id: string) => ({
    onDragOver: (e: DragEvent) => {
      if (!drag || drag === id) return;
      e.preventDefault();
      e.stopPropagation(); // the row behind is a drop target too (the end)
      setOver(id);
    },
    onDragLeave: () => setOver((o) => (o === id ? null : o)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (drag) id === "archived" ? agents.archive(drag) : agents.move(drag, id === "end" ? null : id);
      end();
    },
  });
  const tile = (a: Agent, muted = false) => (
    <button
      key={a.id}
      type="button"
      draggable
      onDragStart={(e) => (e.dataTransfer.setData("text/plain", a.id), (e.dataTransfer.effectAllowed = "move"), setDrag(a.id))}
      onDragEnd={end}
      onClick={() => onOpen(a.id)}
      data-open={drag === a.id || over === a.id}
      {...target(a.id)}
      className={`group/tile relative flex w-24 shrink-0 cursor-grab flex-col items-center gap-0.5 rounded-xl px-1 pt-2.5 pb-2 text-center transition ${EASE} hover:bg-muted focus-visible:bg-muted active:cursor-grabbing ${drag === a.id ? "bg-muted scale-105 shadow-lg" : drag ? "opacity-50" : ""} ${muted ? "opacity-60" : ""}`}
    >
      {over === a.id && <span className="bg-primary absolute top-2 bottom-2 -left-1 w-0.5 rounded-full" aria-hidden />}
      <span aria-hidden className={`bg-background text-muted-foreground absolute -top-1.5 -left-1.5 flex size-5 items-center justify-center rounded-full border shadow-sm transition-opacity duration-200 group-hover/tile:opacity-100 ${drag === a.id ? "opacity-100" : "opacity-0"}`}>
        <GripVertical className="size-3" />
      </span>
      <Folder icon={<a.icon />} muted={muted}>{!muted && open(a) > 0 && <Badge n={open(a)} />}</Folder>
      <span className="w-full truncate text-sm font-medium">{t(a.nameKey)}</span>
      <span className={`w-full truncate text-xs ${open(a) || unknown(a) ? "text-muted-foreground" : "text-emerald-600 dark:text-emerald-400"}`}>{muted ? t("seo.paused") : unknown(a) ? t("seo.notScanned") : open(a) ? t(open(a) > 1 ? "seo.issues" : "seo.issue", { n: open(a) }) : t("seo.allGood")}</span>
    </button>
  );
  return (
    <section className={`${card} p-4`} aria-label={t("seo.agents")}>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-base font-semibold">{t("seo.agents")}</h3>
        <span className="text-muted-foreground text-xs">{drag ? t("seo.dropToPause") : t("seo.agentsCount", { n: agents.active.length })}</span>
      </div>
      <div className="flex flex-wrap gap-2 pt-1.5 pl-1.5" {...target("end")}>
        {agents.active.map((a) => tile(a))}
        {(drag || agents.archived.length > 0) && (
          <button type="button" data-open={over === "archived" || showArchived} {...target("archived")} onClick={() => setShowArchived(!showArchived)} aria-expanded={showArchived} className={`group/tile flex w-24 shrink-0 flex-col items-center gap-0.5 rounded-lg border border-dashed px-1 py-2 text-center transition ${EASE} ${drag ? "border-foreground/40" : "border-transparent"} ${over === "archived" ? "bg-muted" : "hover:bg-muted/60"}`}>
            <Folder icon={<Archive />} muted />
            <span className="text-sm font-medium">{t("seo.archived")}</span>
            <span className="text-muted-foreground text-xs">{drag ? t("seo.dropHere") : t("seo.pausedCount", { n: agents.archived.length })}</span>
          </button>
        )}
      </div>
      {showArchived && agents.archived.length > 0 && <div className="mt-2 flex flex-wrap gap-1 border-t pt-2">{agents.archived.map((a) => tile(a, true))}</div>}
    </section>
  );
}

/** Severity ring: one arc per severity, a small gap between them. */
function Ring({ counts }: { counts: Record<Severity, number> }) {
  const total = counts.critical + counts.warning + counts.suggestion;
  const C = 2 * Math.PI * 42;
  const tone = { critical: "stroke-destructive", warning: "stroke-amber-500", suggestion: "stroke-sky-500" };
  let at = 0;
  return (
    <svg viewBox="0 0 100 100" className="size-28 shrink-0 -rotate-90" role="img" aria-label={t("seo.openCount", { n: total })}>
      <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" className="stroke-muted" />
      {(["critical", "warning", "suggestion"] as const).map((k) => {
        const len = total ? (counts[k] / total) * C : 0;
        const arc = len > 3 && total > counts[k] ? len - 2 : len;
        const el = len > 0 && <circle key={k} cx="50" cy="50" r="42" fill="none" strokeWidth="9" strokeLinecap="butt" className={tone[k]} strokeDasharray={`${arc} ${C}`} strokeDashoffset={-at} />;
        at += len;
        return el;
      })}
      <text x="50" y="50" className="fill-foreground rotate-90 [transform-origin:50%_50%]" textAnchor="middle" dominantBaseline="central" fontSize="24" fontWeight="600">{total}</text>
      <text x="50" y="68" className="fill-muted-foreground rotate-90 [transform-origin:50%_50%]" textAnchor="middle" fontSize="9">{t("seo.open")}</text>
    </svg>
  );
}

/** One agent: its open issues (To do) and the changes it made (Done). */
export function AgentView({ agent, run, log, ai, busy, archived, onBack, onFix: fix, onArchive }: { agent: Agent; run: Run; log: Change[]; ai: boolean; busy: string | null; archived: boolean; onBack: () => void; onFix: (prompt: string, url?: string) => void; onArchive: (on: boolean) => void }) {
  const [tab, setTab] = useState<"todo" | "done">("todo");
  const onFix = (prompt: string, url?: string) => fix(`${prompt} ${followSkill(agent.id)}`, url);
  const findings = run.findings.filter(agent.match);
  const done = log.filter((c) => agent.kinds.includes(c.kind) && c.status === "applied");
  const counts = { critical: 0, warning: 0, suggestion: 0 };
  for (const f of findings) counts[f.severity]++;
  const groups = groupsOf(findings);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button("ghost", "sm")} onClick={onBack}><ChevronLeft /> {t("seo.agents")}</button>
        <span className="text-muted-foreground">/</span>
        <span className="flex items-center gap-1.5 text-sm font-semibold"><agent.icon className="size-4" /> {t(agent.nameKey)}</span>
        <span className={`${tabList} ml-2`} role="tablist">
          {(["todo", "done"] as const).map((x) => (
            <button key={x} type="button" role="tab" aria-selected={tab === x} data-state={tab === x ? "active" : undefined} className={tabTrigger} onClick={() => setTab(x)}>
              {t(x === "todo" ? "seo.todo" : "seo.done")} <span className="text-muted-foreground tabular-nums">{x === "todo" ? findings.length : done.length}</span>
            </button>
          ))}
        </span>
        <span className="ml-auto flex items-center gap-1">
          <button type="button" className={button("ghost", "icon")} title={t(archived ? "seo.restore" : "seo.archivePause")} aria-label={t(archived ? "seo.restore" : "seo.archive")} onClick={() => onArchive(!archived)}>{archived ? <ArchiveRestore /> : <Archive />}</button>
          {ai && <button type="button" className={button("outline", "sm")} disabled={!!busy} onClick={() => onFix(agent.improve)}>{busy === "ask" ? <Loader2 className="animate-spin" /> : <Sparkles />} {t("seo.improve", { name: t(agent.nameKey) })}</button>}
        </span>
      </div>
      {tab === "todo" ? (
        <>
          <section className={`${card} flex items-center gap-6 p-5`}>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <h3 className="text-xl font-semibold">{findings.length ? t(findings.length > 1 ? "seo.agentIssues" : "seo.agentIssue", { n: findings.length, name: t(agent.nameKey) }) : t("seo.agentAllGood", { name: t(agent.nameKey) })}</h3>
              <p className="text-muted-foreground text-sm">{findings.length && counts.critical + counts.warning ? `${t("seo.startThere", { n: counts.critical + counts.warning })} ` : ""}{t(agent.aboutKey)}</p>
              <div className="flex flex-wrap gap-1.5">
                {(["critical", "warning", "suggestion"] as const).map((k) => {
                  const x = SEVERITY[k];
                  return <span key={k} className={`bg-muted flex items-center gap-1 rounded-md px-2 py-1 text-xs ${counts[k] ? x.tone : "text-muted-foreground"}`}><x.icon className="size-3.5" /> {t(`seo.sevN.${k}${counts[k] === 1 ? "" : "s"}` as Key, { n: counts[k] })}</span>;
                })}
              </div>
            </div>
            <Ring counts={counts} />
          </section>
          <SkillCard id={agent.id} />
          {groups.map((g) => (
            <section key={g[0].code} className={card}>
              <div className="flex items-start gap-3 border-b px-4 py-3">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
                  <span className="font-medium">{g[0].title}</span>
                  <span className="text-muted-foreground text-xs">{g[0].hint}</span>
                </span>
                {ai && g.length > 1 && <button type="button" className={button("outline", "sm")} disabled={!!busy} onClick={() => onFix(`Fix this on every page it applies to: ${g[0].title} (${g[0].code}).`)}><Sparkles /> {t("seo.fixAll", { n: g.length })}</button>}
              </div>
              <ul className="divide-y">
                {g.map((f, i) => {
                  const x = SEVERITY[f.severity];
                  return (
                    <li key={i} className="flex items-center gap-3 px-4 py-2 text-sm">
                      <x.icon className={`size-4 shrink-0 ${x.tone}`} aria-label={t(x.labelKey)} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate">{f.url ? path(f.url) : t("seo.wholeSite")}</span>
                        {f.current && <span className="text-muted-foreground truncate text-xs" title={f.current}>{f.current}</span>}
                      </span>
                      {ai && <button type="button" className={button("outline", "sm")} disabled={!!busy} onClick={() => onFix(`${f.fix ? "Fix" : "Explain how to fix"}: ${f.title} (${f.code}).`, f.url)}>{t(f.fix ? "seo.fix" : "seo.how")}</button>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      ) : done.length ? (
        <ul className={`${card} divide-y`}>
          {done.map((c) => (
            <li key={c.id} className="flex items-center gap-2 px-4 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{KIND(c.kind)} · {where(c)}</span>
              <span className="text-muted-foreground text-xs">{c.source === "ai" ? "AI" : c.by} · {when(c.decided ?? c.created)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground p-6 text-center text-sm">{t("seo.nothingDone")}</p>
      )}
    </>
  );
}
