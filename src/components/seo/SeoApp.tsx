import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertOctagon, AlertTriangle, Bot, Check, ChevronDown, Circle, FileText, Gauge, History, Info, ListChecks, Loader2, PenLine, Play, Settings, Sparkles, Square, Type, Undo2, X } from "lucide-react";
import { button, inputClass, sectionLabel } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";
import { post } from "@/lib/post";
import { paginate } from "@/components/app/ListDetail";
import type { Finding, PageFacts, Severity } from "@/lib/seo/checks";
import type { Change, Run, SeoSettings } from "@/lib/seo/store";
import { parseCommand } from "@/lib/commands";
import { insightPrompt, insightsFor, scanNote, type PsResult } from "@/lib/seo/pagespeed";
import { isSpeedSkill, type OwnSkill, type SkillId, type SpeedSkill } from "@/lib/seo/skills";
import { langName, t, type Key } from "@/lib/i18n-react";
import { card, groupsOf, KIND, path, runCheck, SEVERITY, when, where } from "./shared";
import { AgentGrid, AgentView, SkillCard, useAgents, type Agents } from "./Agents";
import { openInEditor } from "../visual/viewStore";

type State = {
  run: Run | null;
  history: { at: number; score: number; issues: number }[];
  keywords: Record<string, string>;
  settings: SeoSettings;
  proposed: Change[];
  log: Change[];
  ai: boolean;
  setup: boolean;
  review: boolean;
  files: { robots: string | null; llms: string | null; sitemap: boolean; robotsRoute: string | null; bots: Record<"search" | "assistants" | "training", boolean> };
  /** The rules the AI writes by: the site's own version, else Gitupcms's. */
  skills: { id: OwnSkill; path: string; text: string; own: boolean }[];
  pagespeed: {
    siteUrl: string | null;
    hasKey: boolean;
    /** The key comes from another site of the same account. */
    sharedKey: boolean;
    keyHint: string | null;
    platformKey: boolean;
    last: { mobile: LastPs | null; desktop: LastPs | null };
  };
};
type Applied = { applied?: number[]; failed?: { id: number; error: string }[]; review?: { number: number; url: string } };
type LastPs = { url: string; at: number; result: PsResult };

// Same layout as Comment settings: sections on the left, one at a time on the right. Title and subtitle: `seo.sec.<id>` and `seo.sec.<id>.sub`.
const SECTIONS = [
  { id: "overview", icon: Gauge, color: "text-emerald-500" },
  { id: "pagespeed", icon: Gauge, color: "text-blue-500" },
  { id: "issues", icon: ListChecks, color: "text-orange-500" },
  { id: "approvals", icon: Check, color: "text-sky-500" },
  { id: "meta", icon: Type, color: "text-violet-500" },
  { id: "writing", icon: PenLine, color: "text-indigo-500" },
  { id: "robots", icon: Bot, color: "text-pink-500" },
  { id: "llms", icon: FileText, color: "text-amber-500" },
  { id: "log", icon: History, color: "text-teal-500" },
  { id: "settings", icon: Settings, color: "text-slate-500" },
] as const;
type Tab = (typeof SECTIONS)[number]["id"];

/** Ready-made requests, so nobody has to know how to ask. Keys; the chip's text (page language) is the prompt. */
const CHIPS: Record<Tab, Key[]> = {
  overview: ["seo.chip.fixImportant", "seo.chip.fixDescriptions", "seo.chip.suggestKeywords", "seo.chip.fixBrokenLinks"],
  pagespeed: [],
  issues: ["seo.chip.fixTitlesDescriptions", "seo.chip.writeAlt", "seo.chip.addSchema", "seo.chip.addShareImages", "seo.chip.explainCritical"],
  approvals: [],
  meta: ["seo.chip.writeDescriptions", "seo.chip.shortenTitles", "seo.chip.uniqueTitles", "seo.chip.suggestKeywords", "seo.chip.useKeywords"],
  writing: [],
  robots: ["seo.chip.addSitemap", "seo.chip.blockTraining", "seo.chip.allowAll", "seo.chip.checkRobots"],
  llms: ["seo.chip.writeLlms", "seo.chip.updateLlms"],
  log: [],
  settings: [],
};

const LONG = new Set(["robots", "llms", "schema", "skill"]);
const RANGE = { title: [30, 60], description: [70, 160] } as const;
const grade = (n: number) => (n >= 90 ? "A" : n >= 80 ? "B" : n >= 65 ? "C" : n >= 50 ? "D" : "F");
const label = "flex flex-col gap-1.5 text-sm font-medium";
const hint = "text-muted-foreground text-xs font-normal";

/** Character count, green inside the range search engines show. */
const Count = ({ value, range }: { value: string; range?: readonly [number, number] }) =>
  range ? <span className={`text-xs tabular-nums ${value.length >= range[0] && value.length <= range[1] ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>{value.length}/{range[1]}</span> : null;

export default function SeoApp({ api, canAdmin }: { api: string; canAdmin: boolean }) {
  const [s, setS] = useState<State | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean; check?: boolean } | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [agentId, setAgentId] = useState<string | null>(null);
  // The speed folder the PageSpeed section was opened from: only its insights and its skill.
  const [speed, setSpeed] = useState<SpeedSkill>("pagespeed");
  const agents = useAgents(`gitupcmsseo:agents:${api}`);

  const load = () => post(api, { action: "state" }).then((x: State) => (setS(x), x), (e) => void setMessage({ error: true, text: e.message }));
  // A site that was never checked is checked on opening: the check only reads. The button is there if it fails.
  useEffect(() => void load().then((x) => (x && !x.run ? act("run", check) : undefined)), []);

  /** Runs `fn` with a spinner on `key`, then reloads; its string is the status line. */
  const act = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setMessage(null);
    try {
      const text = await fn();
      if (text) setMessage({ text, check: key === "run" });
      await load();
    } catch (e: any) {
      setMessage({ error: true, text: e.message });
    }
    setBusy(null);
  };
  const outcome = (r: Applied & { ids?: number[] }, undo = false) => {
    const failed = r.failed?.length ? ` ${t("seo.failed", { n: r.failed.length, errors: r.failed.map((f) => f.error).join(" ") })}` : "";
    if (r.review) return t("seo.openedPr", { n: r.review.number }) + failed;
    if (r.applied?.length) return (undo ? t("seo.undone") : r.applied.length > 1 ? t("seo.committedMany", { n: r.applied.length }) : t("seo.committedOne")) + failed;
    return failed.trim();
  };
  const check = async () => {
    const n = (await runCheck(api, (text) => setMessage({ text }))).facts.length;
    return t(n === 1 ? "seo.checkedPage" : "seo.checkedPages", { n });
  };
  const fixInEditor = (prompt: string) => openInEditor(api.replace(/\/seo$/, ""), prompt);
  // "/pagespeed" typed here is an AI Editor command: it runs there.
  const ask = (prompt: string, url?: string) =>
    parseCommand(prompt) ? fixInEditor(prompt) : act("ask", async () => {
      setReply(null);
      const r = await post(api, { action: "ask", prompt, url });
      setReply(r.reply || null);
      if (!r.ids.length) return t("seo.noChangesProposed");
      if (r.applied || r.review) return outcome(r);
      setTab("approvals");
      return r.ids.length > 1 ? t("seo.toApproveMany", { n: r.ids.length }) : t("seo.toApproveOne");
    });
  const save = (kind: string, value: string, url?: string, target?: string) => act(`save:${kind}:${url ?? target ?? ""}`, async () => outcome(await post(api, { action: "save", kind, url, target, value })));

  if (!s) return message ? <p className="text-destructive text-sm">{message.text}</p> : <Loader2 className="text-muted-foreground size-4 animate-spin" />;
  const current = SECTIONS.find((x) => x.id === tab)!;
  const agent = agentId ? [...agents.active, ...agents.archived].find((a) => a.id === agentId) : undefined;
  const run = s.run;
  const count = (id: Tab) => (id === "approvals" ? s.proposed.length : id === "issues" ? (run?.findings.length ?? 0) : 0);

  return (
    <div className="flex min-h-[640px] min-w-0 flex-col overflow-hidden rounded-xl border md:flex-row">
      <aside className="bg-sidebar flex shrink-0 flex-col border-b md:w-64 md:border-r md:border-b-0">
        <div className="flex h-14 shrink-0 items-center border-b px-4 font-semibold">Gitupcms Marketing</div>
        <nav className="flex gap-1 overflow-x-auto p-2 md:flex-col" aria-label={t("seo.sections")}>
          {SECTIONS.filter((x) => x.id !== "settings" || canAdmin).map((x) => (
            <button key={x.id} type="button" onClick={() => (setTab(x.id), setAgentId(null), setSpeed("pagespeed"))} aria-current={tab === x.id && !agent ? "step" : undefined} className="hover:bg-sidebar-accent aria-[current=step]:bg-sidebar-accent flex shrink-0 items-center gap-3 rounded-lg px-2 py-2 text-left">
              <span className={`bg-background flex size-8 shrink-0 items-center justify-center rounded-lg border ${x.color}`}>
                <x.icon className="size-4" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-medium">{t(`seo.sec.${x.id}` as Key)}</span>
                <span className="text-muted-foreground hidden truncate text-xs md:block">{t(`seo.sec.${x.id}.sub` as Key)}</span>
              </span>
              {count(x.id) > 0 && <span className="bg-muted rounded-full px-1.5 text-xs tabular-nums">{count(x.id)}</span>}
            </button>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-6">
          <h2 className="text-lg font-semibold">{agent ? t("seo.agents") : t(`seo.sec.${current.id}` as Key)}</h2>
          {message && !(tab === "pagespeed" && message.check && !message.error) && (
            <p role={message.error ? "alert" : "status"} className={`ml-2 truncate text-sm ${message.error ? "text-destructive" : "text-muted-foreground"}`} title={message.text}>
              {message.text}
            </p>
          )}
          {tab !== "pagespeed" && (
            <button type="button" className={`${button("outline", "sm")} ml-auto`} disabled={!!busy} onClick={() => act("run", check)}>
              {busy === "run" ? <Loader2 className="animate-spin" /> : <Play />} {t(busy === "run" ? "cmd.checking" : run ? "seo.checkAgain" : "seo.checkSite")}
            </button>
          )}
        </header>
        <div className="p-6">
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            {!s.setup && (
              <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
                {t("seo.noSetup")}
              </p>
            )}
            {agent && run ? (
              <AgentView agent={agent} run={run} log={s.log} ai={s.ai} busy={busy} archived={agents.archived.includes(agent)} onBack={() => setAgentId(null)} onFix={ask} onArchive={(on) => agents.archive(agent.id, on)} />
            ) : (
            <>
            {CHIPS[tab].length > 0 && <AskBar chips={CHIPS[tab].filter((c) => !(s.files.sitemap && c === "seo.chip.addSitemap")).map((c) => t(c))} ai={s.ai} busy={busy === "ask"} disabled={!run} reply={reply} onAsk={(p) => ask(p)} />}
            {!run && (tab === "overview" || tab === "issues" || tab === "meta") ? (
              <div className="flex flex-col items-center gap-3 rounded-lg border p-10 text-center">
                <current.icon className="text-muted-foreground size-8" />
                <p className="text-sm">{t(tab === "overview" ? "seo.empty" : `seo.empty.${tab}`)}</p>
                {busy === "run" ? (
                  <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> {t("cmd.checking")}</p>
                ) : (
                  <button type="button" className={button("primary")} disabled={!!busy} onClick={() => act("run", check)}><Play /> {t("seo.checkSite")}</button>
                )}
              </div>
            ) : (
              <>
                {tab === "overview" && run && <Overview run={run} s={s} busy={busy} agents={agents} onAgent={(id) => (isSpeedSkill(id) ? (setSpeed(id), setTab("pagespeed")) : setAgentId(id))} onFix={(p) => ask(p)} go={setTab} />}
                {tab === "issues" && run && <Issues run={run} ai={s.ai} busy={busy} onFix={ask} />}
                {tab === "pagespeed" && <PageSpeed skill={speed} api={api} ps={s.pagespeed} ai={s.ai} busy={busy} onFix={fixInEditor} onScan={load} />}
                {tab === "approvals" && <Approvals list={s.proposed} busy={busy} act={act} api={api} outcome={outcome} />}
                {tab === "meta" && run && <Meta pages={run.facts} keywords={s.keywords} ai={s.ai} busy={busy} onSave={save} onAsk={ask} />}
                {tab === "writing" && s.skills.map((x) => (
                  <TextFile key={`${x.id}:${x.text}`} name={x.path} value={x.text} busy={busy === `save:skill:${x.id}`} onSave={(v) => save("skill", v, undefined, x.id)} onReset={x.own ? () => save("skill", "", undefined, x.id) : undefined} help={t(`seo.writing.${x.id}`)} />
                ))}
                {tab === "robots" && <Robots s={s} busy={busy} onSave={save} onBots={(group, allow) => act(`bots:${group}`, async () => outcome(await post(api, { action: "bots", group, allow })))} />}
                {tab === "llms" && <TextFile key={s.files.llms ?? ""} name="public/llms.txt" value={s.files.llms ?? ""} busy={busy === "save:llms:"} onSave={(v) => save("llms", v)} help={t("seo.llmsHelp")} />}
              </>
            )}
            {tab === "log" && <Log list={s.log} busy={busy} onUndo={(id) => act(`undo:${id}`, async () => outcome({ ...(await post(api, { action: "undo", id })), applied: [id] }, true))} />}
            {tab === "settings" && canAdmin && (
              <>
                <SettingsForm value={s.settings} busy={busy === "settings"} onSave={(settings) => act("settings", async () => (await post(api, { action: "settings", settings }), t("seo.saved")))} />
                <KeyForm ps={s.pagespeed} busy={busy} onSave={(key) => act("pagespeed-key", async () => (await post(api, { action: "pagespeed-key", key }), t("seo.saved")))} />
              </>
            )}
            </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function AskBar({ chips, ai, busy, disabled, reply, onAsk }: { chips: string[]; ai: boolean; busy: boolean; disabled: boolean; reply: string | null; onAsk: (p: string) => void }) {
  const [prompt, setPrompt] = useState("");
  if (!ai) return <p className="text-muted-foreground rounded-lg border p-3 text-sm">{t("seo.noAi")}</p>;
  const off = busy || disabled;
  return (
    <form
      className="bg-muted/40 flex flex-col gap-2 rounded-lg border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (prompt.trim()) onAsk(prompt.trim());
      }}
    >
      <div className="flex gap-2">
        <input className={`${inputClass} h-9`} placeholder={t(disabled ? "seo.checkFirst" : "seo.askPlaceholder")} value={prompt} onChange={(e) => setPrompt(e.target.value)} disabled={off} aria-label={t("seo.askAi")} />
        <button type="submit" className={button("primary")} disabled={off || !prompt.trim()}>
          {busy ? <Loader2 className="animate-spin" /> : <Sparkles />} {t("seo.ask")}
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <button key={c} type="button" className={`${button("outline", "sm")} rounded-full`} disabled={off} onClick={() => onAsk(c)}>
            {c}
          </button>
        ))}
      </div>
      {reply && <p className="text-sm"><Sparkles className="mr-1 inline size-3.5 text-violet-500" />{reply}</p>}
    </form>
  );
}


function Overview({ run, s, busy, agents, onAgent, onFix, go }: { run: Run; s: State; busy: string | null; agents: Agents; onAgent: (id: SkillId) => void; onFix: (p: string) => void; go: (t: Tab) => void }) {
  // Archived (paused) agents' issues leave the next steps.
  const groups = groupsOf(run.findings.filter((f) => !agents.archived.some((a) => a.match(f))));
  const by = (sev: Severity) => run.findings.filter((f) => f.severity === sev).length;
  const speed = s.pagespeed.last.mobile ?? s.pagespeed.last.desktop;
  const pending = run.facts.filter((p) => p.pending?.length).length;
  return (
    <>
      <AgentGrid run={run} agents={agents} insights={speed?.result.insights ?? null} onOpen={onAgent} />
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="flex flex-col gap-1 rounded-lg border p-4">
          <span className="text-muted-foreground text-sm">{t("seo.score")}</span>
          <span className="text-2xl font-semibold tabular-nums">{run.score}<span className="text-muted-foreground text-base"> · {grade(run.score)}</span></span>
          <span className="text-muted-foreground text-xs">{t(run.facts.length === 1 ? "seo.page" : "seo.pages", { n: run.facts.length })} · {when(run.at)}</span>
        </div>
        {(["critical", "warning", "suggestion"] as const).map((sev) => {
          const x = SEVERITY[sev];
          return (
            <div key={sev} className="flex flex-col gap-1 rounded-lg border p-4">
              <span className="text-muted-foreground flex items-center justify-between text-sm">{t(`seo.sevs.${sev}` as Key)} <x.icon className={`size-4 ${x.tone}`} /></span>
              <span className="text-2xl font-semibold tabular-nums">{by(sev)}</span>
            </div>
          );
        })}
      </div>
      {s.history.length > 1 && (
        <p className="text-muted-foreground text-xs">
          {t("seo.earlier", { list: s.history.slice(1, 6).map((h) => `${h.score} (${new Intl.DateTimeFormat(document.documentElement.lang || "en", { dateStyle: "medium" }).format(h.at)})`).join(" · ") })}
          {s.settings.schedule !== "off" && ` · ${t(s.settings.schedule === "daily" ? "seo.autoDaily" : "seo.autoWeekly")}`}
        </p>
      )}
      {pending > 0 && (
        <p className="text-muted-foreground rounded-lg border p-3 text-sm">
          {pending > 1 ? t("seo.pendingMany", { n: pending }) : t("seo.pendingOne")}
        </p>
      )}
      {s.proposed.length > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-4 text-sm">
          <span><strong>{s.proposed.length}</strong> {t(s.proposed.length > 1 ? "seo.waitingMany" : "seo.waitingOne")}</span>
          <button type="button" className={button("outline", "sm")} onClick={() => go("approvals")}>{t("seo.review")}</button>
        </div>
      )}
      <section className={card}>
        <p className="border-b px-4 py-3 text-sm font-medium">{t("seo.nextSteps")}</p>
        {groups.length ? (
          <ul className="divide-y">
            {groups.slice(0, 6).map((g) => {
              const x = SEVERITY[g[0].severity];
              return (
                <li key={g[0].code} className="flex items-start gap-3 px-4 py-3 text-sm">
                  <x.icon className={`mt-0.5 size-4 shrink-0 ${x.tone}`} aria-label={t(x.labelKey)} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-medium">{g[0].title}{g.length > 1 && <span className="text-muted-foreground font-normal"> · {t("seo.pages", { n: g.length })}</span>}</span>
                    <span className="text-muted-foreground text-xs">{g[0].hint}</span>
                  </span>
                  {s.ai && <button type="button" className={button("outline", "sm")} disabled={!!busy} onClick={() => onFix(`Fix this on every page it applies to: ${g[0].title} (${g[0].code}).`)}><Sparkles /> {t(g[0].fix ? "seo.fixWithAi" : "seo.howToFix")}</button>}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted-foreground p-6 text-center text-sm">{t("seo.nothingToFix")}</p>
        )}
      </section>
      <section className={card}>
        <p className="border-b px-4 py-3 text-sm font-medium">{t("seo.recentChanges")}</p>
        {s.log.length ? (
          <ul className="divide-y">
            {s.log.slice(0, 5).map((c) => (
              <li key={c.id} className="flex items-center gap-2 px-4 py-2 text-sm">
                <span className="text-muted-foreground w-24 shrink-0 text-xs">{t(`seo.status.${c.status}` as Key)}</span>
                <span className="min-w-0 flex-1 truncate">{KIND(c.kind)} · {where(c)}</span>
                <span className="text-muted-foreground text-xs">{c.source === "ai" ? "AI" : c.by}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground p-6 text-center text-sm">{t("seo.noChanges")}</p>
        )}
      </section>
    </>
  );
}

function Issues({ run, ai, busy, onFix }: { run: Run; ai: boolean; busy: string | null; onFix: (p: string, url?: string) => void }) {
  const [severity, setSeverity] = useState("");
  const [category, setCategory] = useState("");
  const groups = useMemo(() => groupsOf(run.findings.filter((f) => (!severity || f.severity === severity) && (!category || f.category === category))), [run, severity, category]);
  return (
    <>
      <div className="flex gap-2">
        <Select aria-label={t("seo.severity")} size="sm" value={severity} onChange={setSeverity} options={[{ value: "", label: t("seo.everySeverity") }, ...Object.entries(SEVERITY).map(([value, x]) => ({ value, label: t(x.labelKey) }))]} />
        <Select aria-label={t("seo.category")} size="sm" value={category} onChange={setCategory} options={[{ value: "", label: t("seo.everyCategory") }, ...["indexing", "meta", "content", "links", "schema", "social", "keywords"].map((c) => ({ value: c, label: t(`seo.cat.${c}` as Key) }))]} />
      </div>
      {groups.length ? (
        groups.map((g) => {
          const x = SEVERITY[g[0].severity];
          return (
            <details key={g[0].code} className={`${card} group`}>
              <summary className="flex cursor-pointer items-start gap-3 px-4 py-3 text-sm">
                <x.icon className={`mt-0.5 size-4 shrink-0 ${x.tone}`} aria-label={t(x.labelKey)} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium">{g[0].title} <span className="text-muted-foreground font-normal">· {g.length}</span></span>
                  <span className="text-muted-foreground text-xs">{g[0].hint}</span>
                </span>
                <span className={sectionLabel}>{t(`seo.cat.${g[0].category}` as Key)}</span>
              </summary>
              <ul className="divide-y border-t">
                {g.map((f, i) => (
                  <li key={i} className="flex items-center gap-3 px-4 py-2 text-sm">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{f.url ? path(f.url) : t("seo.wholeSite")}</span>
                      {f.current && <span className="text-muted-foreground truncate text-xs" title={f.current}>{f.current}</span>}
                    </span>
                    {ai && f.url && <button type="button" className={button("ghost", "sm")} disabled={!!busy} onClick={() => onFix(`${f.fix ? "Fix" : "Explain how to fix"}: ${f.title} (${f.code}).`, f.url)}><Sparkles /> {t(f.fix ? "seo.fix" : "seo.how")}</button>}
                  </li>
                ))}
              </ul>
            </details>
          );
        })
      ) : (
        <p className="text-muted-foreground p-6 text-center text-sm">{t("seo.noIssues")}</p>
      )}
    </>
  );
}

function Approvals({ list, busy, act, api, outcome }: { list: Change[]; busy: string | null; act: (k: string, fn: () => Promise<string | void>) => void; api: string; outcome: (r: Applied) => string }) {
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const ids = picked.size ? [...picked] : list.map((c) => c.id);
  if (!list.length) return <p className="text-muted-foreground p-6 text-center text-sm">{t("seo.nothingWaiting")}</p>;
  const toggle = (id: number) => setPicked((p) => (p.has(id) ? (p.delete(id), new Set(p)) : new Set(p.add(id))));
  return (
    <>
      <div className="flex items-center gap-2">
        <button type="button" className={button("primary", "sm")} disabled={!!busy} onClick={() => act("approve", async () => outcome(await post(api, { action: "approve", ids, edits })))}>
          {busy === "approve" ? <Loader2 className="animate-spin" /> : <Check />} {picked.size ? t("seo.approveSelected", { n: picked.size }) : t("seo.approveAll")}
        </button>
        <button type="button" className={button("outline", "sm")} disabled={!!busy} onClick={() => act("reject", async () => (await post(api, { action: "reject", ids }), t("seo.status.rejected")))}>
          <X /> {picked.size ? t("seo.rejectSelected", { n: picked.size }) : t("seo.rejectAll")}
        </button>
      </div>
      {list.map((c) => {
        const value = edits[c.id] ?? c.after;
        const long = LONG.has(c.kind);
        return (
          <div key={c.id} className={`${card} flex flex-col gap-2 p-4`}>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="size-4" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
              {KIND(c.kind)} · {where(c)}
              <span className="text-muted-foreground ml-auto text-xs font-normal">{c.source === "ai" ? "AI" : c.by}</span>
            </label>
            {c.note && <p className="text-muted-foreground text-xs">{c.note}</p>}
            {c.kind === "alt" && c.target && <img src={c.target} alt="" className="bg-muted max-h-40 self-start rounded-md border object-contain" />}
            {c.kind === "redirect" && <p className="text-muted-foreground text-xs">{t("seo.redirectNote", { from: where(c) })}</p>}
            {c.kind === "sitemap" ? (
              <p className="text-sm">{t("seo.sitemapNote")}</p>
            ) : (
              <>
            <p className="text-muted-foreground text-xs"><span className={sectionLabel}>{t("seo.now")}</span> {c.before == null ? t("seo.none") : long ? t("seo.lines", { n: c.before.split("\n").length }) : c.before || t("seo.none")}</p>
            <textarea className={`${inputClass} py-2 ${long ? "min-h-48 font-mono text-xs" : "min-h-16"}`} value={value} onChange={(e) => setEdits({ ...edits, [c.id]: e.target.value })} aria-label={t("seo.newValue", { kind: KIND(c.kind) })} />
              </>
            )}
            <div className="flex items-center gap-2">
              <Count value={value} range={RANGE[c.kind as keyof typeof RANGE]} />
              <button type="button" className={`${button("ghost", "sm")} ml-auto`} disabled={!!busy} onClick={() => act(`approve:${c.id}`, async () => outcome(await post(api, { action: "approve", ids: [c.id], edits })))}><Check /> {t("seo.approve")}</button>
              <button type="button" className={button("ghost", "sm")} disabled={!!busy} onClick={() => act(`reject:${c.id}`, async () => (await post(api, { action: "reject", ids: [c.id] }), t("seo.status.rejected")))}><X /> {t("seo.reject")}</button>
            </div>
          </div>
        );
      })}
    </>
  );
}

/** What's off in a page's snippet, for the list's dots and the "Needs work" filter. */
const COLS = "grid-cols-[minmax(0,1fr)_4.5rem_5.5rem_minmax(0,8rem)_1rem]";
/** A field's length, with a dot: green inside the range, amber outside (or missing). */
const Length = ({ value, range: [lo, hi] }: { value: string; range: readonly [number, number] }) => {
  const ok = value.length >= lo && value.length <= hi;
  return (
    <span className="flex items-center gap-1.5 text-xs tabular-nums" title={ok ? t("seo.goodLength") : value ? t("seo.aimFor", { lo, hi }) : t("seo.missing")}>
      <span className={`size-1.5 shrink-0 rounded-full ${ok ? "bg-emerald-500" : "bg-amber-500"}`} />
      <span className={ok ? "text-muted-foreground" : ""}>{value ? `${value.length}/${hi}` : t("seo.noneShort")}</span>
    </span>
  );
};
const snippetIssues = (p: PageFacts, keyword: string) => {
  const off = (v: string, [lo, hi]: readonly [number, number]) => v.length < lo || v.length > hi;
  return [off(p.title, RANGE.title) && "title", off(p.description, RANGE.description) && "description", !keyword && "keyword"].filter(Boolean) as string[];
};

function Meta({ pages, keywords, ai, busy, onSave, onAsk }: { pages: PageFacts[]; keywords: Record<string, string>; ai: boolean; busy: string | null; onSave: (kind: string, value: string, url: string) => void; onAsk: (p: string, url: string) => void }) {
  const [q, setQ] = useState("");
  const [show, setShow] = useState("todo");
  const [open, setOpen] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const rows = pages
    .filter((p) => p.status < 400)
    .map((p) => ({ p, issues: snippetIssues(p, keywords[p.url] ?? "") }))
    .filter(({ p, issues }) => (show === "all" || issues.length > 0) && `${path(p.url)} ${p.title}`.toLowerCase().includes(q.trim().toLowerCase()));
  const { visible, current, pageCount } = paginate(rows, page, 15);
  const todo = pages.filter((p) => p.status < 400 && snippetIssues(p, keywords[p.url] ?? "").length).length;
  return (
    <>
      <p className="text-muted-foreground text-sm">{t("seo.metaIntro")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${inputClass} h-9 min-w-48 flex-1`} placeholder={`${t("seo.searchPages")}…`} aria-label={t("seo.searchPages")} value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} />
        <div className="w-44">
          <Select value={show} onChange={(v) => (setShow(v), setPage(1))} options={[{ value: "todo", label: t("seo.needsWork", { n: todo }) }, { value: "all", label: t("seo.allPages", { n: pages.filter((p) => p.status < 400).length }) }]} />
        </div>
      </div>
      <section className={`${card} overflow-hidden`}>
        <div className={`text-muted-foreground grid ${COLS} gap-3 border-b px-4 py-2 text-[11px] font-medium`} aria-hidden>
          <span>{t("seo.colPage")}</span><span>{KIND("title")}</span><span>{KIND("description")}</span><span>{t("seo.colKeyword")}</span><span />
        </div>
        {visible.length === 0 && <p className="text-muted-foreground p-4 text-sm">{t(show === "todo" && !q ? "seo.allPagesGood" : "seo.noMatch")}</p>}
        {visible.map(({ p, issues }) => {
          const isOpen = open === p.url;
          return (
            <div key={p.url} className="border-b last:border-b-0">
              <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.url)} className={`hover:bg-muted/50 grid w-full ${COLS} items-center gap-3 px-4 py-2 text-left ${isOpen ? "bg-muted/50" : ""}`}>
                <span className="grid min-w-0 gap-0.5">
                  <span className="truncate text-sm font-medium">{p.title || t("seo.noTitle")}</span>
                  <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
                    <span className="truncate">{path(p.url)}</span>
                    {!!p.pending?.length && <span className="bg-muted shrink-0 rounded px-1 text-[10px]">{t("seo.waitingDeploy")}</span>}
                  </span>
                </span>
                <Length value={p.title} range={RANGE.title} />
                <Length value={p.description} range={RANGE.description} />
                <span className={`truncate text-xs ${keywords[p.url] ? "" : "text-muted-foreground"}`}>{keywords[p.url] || "—"}</span>
                <ChevronDown className={`text-muted-foreground size-4 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-label={issues.length ? t("seo.toFix", { n: issues.length }) : t("seo.good")} />
              </button>
              {isOpen && (
                <div className="bg-muted/30 flex flex-col gap-3 border-t px-4 py-3">
                  <div className="flex items-center gap-2">
                    <a href={p.url} target="_blank" rel="noreferrer" className="text-muted-foreground min-w-0 flex-1 truncate text-xs hover:underline">{p.url}</a>
                    {ai && <button type="button" className={button("ghost", "sm")} disabled={!!busy} onClick={() => onAsk("Suggest a focus keyword if it has none, then write a better title and description for this page using it.", p.url)}><Sparkles /> {t("seo.suggest")}</button>}
                  </div>
                  <MetaField key={`keyword${keywords[p.url] ?? ""}`} field="keyword" value={keywords[p.url] ?? ""} busy={busy === `save:keyword:${p.url}`} onSave={(v) => onSave("keyword", v, p.url)} />
                  {(["title", "description"] as const).map((field) => <MetaField key={field + p[field]} field={field} value={p[field]} busy={busy === `save:${field}:${p.url}`} onSave={(v) => onSave(field, v, p.url)} />)}
                </div>
              )}
            </div>
          );
        })}
      </section>
      {pageCount > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <span className="text-muted-foreground">{t("seo.pageOf", { n: current, total: pageCount })}</span>
          <button type="button" className={button("outline", "sm")} disabled={current === 1} onClick={() => setPage(current - 1)}>{t("seo.previous")}</button>
          <button type="button" className={button("outline", "sm")} disabled={current === pageCount} onClick={() => setPage(current + 1)}>{t("seo.next")}</button>
        </div>
      )}
    </>
  );
}
function MetaField({ field, value, busy, onSave }: { field: "title" | "description" | "keyword"; value: string; busy: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  const Tag = field === "description" ? "textarea" : "input";
  return (
    <label className={label}>
      <span className="flex items-center justify-between">{KIND(field)} <span className="flex items-center gap-2">{busy && <Loader2 className="size-3.5 animate-spin" />}<Count value={v} range={field === "keyword" ? undefined : RANGE[field]} /></span></span>
      <Tag className={`${inputClass} ${field === "description" ? "min-h-16 py-2" : "h-9"}`} placeholder={field === "keyword" ? t("seo.keywordPlaceholder") : undefined} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} />
    </label>
  );
}

function Robots({ s, busy, onSave, onBots }: { s: State; busy: string | null; onSave: (kind: string, value: string) => void; onBots: (group: string, allow: boolean) => void }) {
  const GROUPS = [
    { id: "search", title: t("seo.aiSearch"), help: t("seo.aiSearchHelp") },
    { id: "assistants", title: t("seo.aiAssistants"), help: t("seo.aiAssistantsHelp") },
    { id: "training", title: t("seo.aiTraining"), help: t("seo.aiTrainingHelp") },
  ] as const;
  return (
    <>
      {s.files.robotsRoute && <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">{t("seo.robotsRoute", { file: s.files.robotsRoute })}</p>}
      <section className={`${card} flex items-start justify-between gap-4 px-4 py-3 text-sm font-medium`}>
        <span className="flex flex-col gap-1">
          {KIND("sitemap")}
          <span className={hint}>{t(s.files.sitemap ? "seo.sitemapOn" : "seo.sitemapOff")}</span>
        </span>
        {!s.files.sitemap && (
          <button type="button" className={button("outline", "sm")} disabled={!!busy} onClick={() => onSave("sitemap", "on")}>
            {busy === "save:sitemap:" && <Loader2 className="animate-spin" />} {t("seo.chip.addSitemap")}
          </button>
        )}
      </section>
      <section className={`${card} divide-y`}>
        {GROUPS.map((g) => {
          const allowed = !s.files.bots[g.id];
          return (
            <label key={g.id} className="flex items-start justify-between gap-4 px-4 py-3 text-sm font-medium">
              <span className="flex flex-col gap-1">{g.title}<span className={hint}>{g.help}</span></span>
              <span className="flex items-center gap-2">
                {busy === `bots:${g.id}` && <Loader2 className="size-3.5 animate-spin" />}
                <span className="text-muted-foreground text-xs font-normal">{t(allowed ? "seo.allowed" : "seo.blocked")}</span>
                <input type="checkbox" role="switch" className="mt-0.5 size-4 accent-current" checked={allowed} disabled={!!busy} onChange={(e) => onBots(g.id, e.target.checked)} />
              </span>
            </label>
          );
        })}
      </section>
      <TextFile key={s.files.robots ?? ""} name="public/robots.txt" value={s.files.robots ?? ""} busy={busy === "save:robots:"} onSave={(v) => onSave("robots", v)} help={t("seo.robotsHelp")} />
    </>
  );
}

function TextFile({ name, value, busy, help, onSave, onReset }: { name: string; value: string; busy: boolean; help: string; onSave: (v: string) => void; /** Back to the default text. */ onReset?: () => void }) {
  const [v, setV] = useState(value);
  return (
    <div className="flex flex-col gap-1.5">
      <label className={label}>
        <span className="font-mono text-xs">{name}</span>
        <span className={hint}>{help}</span>
        <textarea className={`${inputClass} min-h-64 py-2 font-mono text-xs`} value={v} onChange={(e) => setV(e.target.value)} placeholder={t("seo.noFile")} />
      </label>
      <div className="flex gap-2">
        <button type="button" className={button("primary", "sm")} disabled={busy || v === value} onClick={() => onSave(v)}>{busy && <Loader2 className="animate-spin" />} {t("seo.save")}</button>
        {onReset && <button type="button" className={button("ghost", "sm")} disabled={busy} onClick={() => confirm(t("seo.restoreConfirm")) && onReset()}><Undo2 /> {t("seo.restoreDefault")}</button>}
      </div>
    </div>
  );
}

function Log({ list, busy, onUndo }: { list: Change[]; busy: string | null; onUndo: (id: number) => void }) {
  const [source, setSource] = useState("");
  const shown = list.filter((c) => !source || c.source === source);
  return (
    <>
      <Select aria-label={t("seo.madeBy")} size="sm" className="self-start" value={source} onChange={setSource} options={[{ value: "", label: t("seo.everyone") }, { value: "ai", label: "AI" }, { value: "you", label: t("seo.people") }]} />
      {shown.length ? (
        <ul className={`${card} divide-y`}>
          {shown.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
              <span className="flex items-center gap-2">
                <span className="font-medium">{KIND(c.kind)} · {where(c)}</span>
                <span className="bg-muted rounded px-1.5 text-xs">{t(`seo.status.${c.status}` as Key)}</span>
                <span className="text-muted-foreground ml-auto text-xs">{c.source === "ai" ? "AI" : c.by} · {when(c.decided ?? c.created)}</span>
                {c.status === "applied" && <button type="button" className={button("ghost", "sm")} disabled={!!busy} onClick={() => onUndo(c.id)}>{busy === `undo:${c.id}` ? <Loader2 className="animate-spin" /> : <Undo2 />} {t("seo.undo")}</button>}
              </span>
              {!LONG.has(c.kind) && c.kind !== "sitemap" && <span className="text-muted-foreground truncate text-xs" title={c.after}>{c.before || t("seo.default")} → {c.after || t("seo.default")}</span>}
              {c.reason && <span className="text-muted-foreground text-xs">{c.reason}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground p-6 text-center text-sm">{t("seo.noChanges")}</p>
      )}
    </>
  );
}

const scoreTone = (n: number) => (n >= 90 ? "border-emerald-500 text-emerald-600 dark:text-emerald-400" : n >= 50 ? "border-amber-500 text-amber-600 dark:text-amber-400" : "border-red-500 text-red-600 dark:text-red-400");
/** t() with React nodes (like links) in its {placeholders}. */
const tx = (key: Key, nodes: Record<string, ReactNode>) =>
  t(key).split(/\{(\w+)\}/).map((part, i) => (i % 2 ? <Fragment key={i}>{part in nodes ? nodes[part] : `{${part}}`}</Fragment> : part));

const linkClass = "text-foreground underline underline-offset-4 hover:text-foreground";

/** The "no address for PageSpeed" warning, with links to Deploy (AI Editor) and its Preview URL setting. */
function NoUrlAlert({ api }: { api: string }) {
  // api is /api/<owner>/<repo>/<branch>/seo
  const base = api.replace(/^\/api/, "").replace(/\/seo$/, "");
  return (
    <p role="alert" className="text-muted-foreground rounded-lg border p-3 text-sm">
      {tx("seo.ps.noUrlLink", {
        deploy: <a href={`${base}/editor?view=preview`} className={linkClass}>{t("seo.ps.noUrl.deploy")}</a>,
        settings: <a href={`${base}/editor?preview=1`} className={linkClass}>{t("seo.ps.noUrl.settings")}</a>,
      })}
    </p>
  );
}

const PS_ICON = { bad: { icon: AlertTriangle, tone: "text-red-500" }, medium: { icon: Square, tone: "text-amber-500" }, info: { icon: Circle, tone: "text-muted-foreground" } } as const;

function Score({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className={`flex size-20 items-center justify-center rounded-full border-4 text-xl font-semibold tabular-nums ${value == null ? "border-muted text-muted-foreground" : scoreTone(value)}`} aria-label={`${label}: ${value ?? "—"}`}>
        {value ?? "—"}
      </span>
      <span className="text-muted-foreground text-center text-xs">{label}</span>
    </div>
  );
}

function PageSpeed({ skill, api, ps, ai, busy, onFix, onScan }: { skill: SpeedSkill; api: string; ps: State["pagespeed"]; ai: boolean; busy: string | null; onFix: (p: string) => void; /** Reloads the state, so the folder shows the new count. */ onScan: () => void }) {
  const [strategy, setStrategy] = useState("mobile");
  const [results, setResults] = useState<Record<string, { url: string; at?: number; result: PsResult } | undefined>>(() => ({
    mobile: ps.last.mobile ?? undefined,
    desktop: ps.last.desktop ?? undefined,
  }));
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = results[strategy];
  const run = async (s = strategy) => {
    setWorking(true);
    setError(null);
    try {
      const r = await post(api, { action: "pagespeed", strategy: s, force: !!results[s] });
      setResults((p) => ({ ...p, [s]: { url: r.url, at: r.at, result: r.result } }));
      onScan();
    } catch (e: any) {
      if (e.message === t("seo.ps.noUrl")) setNoUrl(true);
      else setError(e.message);
    }
    setWorking(false);
  };
  const [noUrl, setNoUrl] = useState(false);
  // A published change is live only after Cloudflare has built it: until then a scan measures the old version.
  const [build, setBuild] = useState<Parameters<typeof scanNote>[0]>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const check = async () => {
      const { data } = await fetch(`${api.replace(/\/seo$/, "")}/deploy?builds=1`).then((r) => r.json()).catch(() => ({ data: null }));
      if (stopped) return;
      setBuild(data ?? null);
      // Slowly while idle, so a Publish from the chat next to this screen is noticed.
      timer = setTimeout(check, data?.state === "running" ? 8000 : 30_000);
    };
    void check();
    return () => ((stopped = true), clearTimeout(timer));
  }, [api]);
  const note = scanNote(build, data?.at);
  const insights = data ? (insightsFor(skill, data.result.insights) ?? data.result.insights) : [];
  const address = data?.url ?? ps.siteUrl;
  return (
    <>
      <p className="text-muted-foreground text-sm">{t("seo.ps.intro")}</p>
      <SkillCard id={skill} />
      {!ps.siteUrl && !data && <NoUrlAlert api={api} />}
      {noUrl && <NoUrlAlert api={api} />}
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label={t("seo.ps.mobile")} value={strategy} onChange={setStrategy} options={[{ value: "mobile", label: t("seo.ps.mobile") }, { value: "desktop", label: t("seo.ps.desktop") }]} />
        <button type="button" className={button("primary")} disabled={working || !!busy || !ps.siteUrl} onClick={() => void run()}>
          {working ? <Loader2 className="animate-spin" /> : <Play />} {t(data ? "seo.ps.rescan" : "seo.ps.run")}
        </button>
      </div>
      {address && (
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="truncate font-mono" title={address}>{address}</span>
          {data?.at && <span>· {t("seo.ps.scanned", { date: when(data.at) })}</span>}
        </p>
      )}
      {!results.mobile && !results.desktop && ps.siteUrl && <p className="text-muted-foreground text-sm">{t("seo.ps.noScan")}</p>}
      {note && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {note === "building" ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <Info className="size-4 shrink-0" />} {t(note === "building" ? "seo.ps.building" : "seo.ps.stale")}
        </p>
      )}
      {error && <p role="alert" className="bg-destructive/10 text-destructive rounded-lg border border-destructive/30 p-3 text-sm">{error}</p>}
      {!ps.hasKey && !ps.platformKey && <p className="text-muted-foreground rounded-lg border p-3 text-xs">{t("seo.ps.keyHint")}</p>}
      {working && !data && <p className="text-muted-foreground flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> {t("seo.ps.working")}</p>}
      {data && (
        <>
          <section className={`${card} flex flex-wrap items-center justify-around gap-4 p-4`}>
            <Score label={t("seo.ps.performance")} value={data.result.scores.performance} />
            <Score label={t("seo.ps.accessibility")} value={data.result.scores.accessibility} />
            <Score label={t("seo.ps.bestPractices")} value={data.result.scores.bestPractices} />
            <Score label={t("seo.ps.seo")} value={data.result.scores.seo} />
            {data.result.agentic && (
              <span className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 self-center rounded-full border border-emerald-500/30 px-3 py-1 text-xs font-medium">
                {t("seo.ps.agentic")} {data.result.agentic.passed}/{data.result.agentic.total}
              </span>
            )}
          </section>
          <section className={card}>
            <p className="border-b px-4 py-3 text-sm font-medium">{t("seo.ps.insights")}</p>
            {insights.length ? (
              <ul className="divide-y">
                {insights.map((i) => {
                  const x = PS_ICON[i.severity];
                  return (
                    <li key={i.id}>
                      <details className="group">
                        <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 text-sm">
                          <x.icon className={`size-4 shrink-0 ${x.tone}`} aria-label={i.severity} />
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="font-medium">{i.title}</span>
                            {i.displayValue && <span className="text-muted-foreground text-xs">{i.displayValue}</span>}
                          </span>
                          <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="bg-muted/30 flex flex-col gap-3 border-t px-4 py-3 text-sm">
                          <p className="text-muted-foreground">{i.description}</p>
                          {i.resources.length > 0 && (
                            <div>
                              <p className={sectionLabel}>{t("seo.ps.details")}</p>
                              <ul className="mt-1 flex flex-col gap-1">
                                {i.resources.map((r, k) => (
                                  <li key={k} className="flex flex-wrap items-baseline gap-x-2 text-xs">
                                    <span className="max-w-full min-w-40 flex-1 truncate font-mono" title={r.url}>{r.url}</span>
                                    {r.value && <span className="text-muted-foreground max-w-full tabular-nums">{r.value}</span>}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {ai ? (
                            <button type="button" className={`${button("outline", "sm")} self-start`} disabled={!!busy} onClick={() => onFix(insightPrompt(i, data.url, skill, langName()))}>
                              <Sparkles /> {t("seo.fixWithAi")}
                            </button>
                          ) : (
                            <p className="text-muted-foreground text-xs">{t("seo.noAi")}</p>
                          )}
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-muted-foreground p-6 text-center text-sm">{t("seo.ps.noInsights")}</p>
            )}
          </section>
        </>
      )}
    </>
  );
}

function KeyForm({ ps, busy, onSave }: { ps: State["pagespeed"]; busy: string | null; onSave: (key: string) => void }) {
  const [key, setKey] = useState("");
  return (
    <div className={`${card} flex flex-col gap-2 p-4`}>
      <label className={label}>
        {t("seo.ps.key")}
        <span className={hint}>{t("seo.ps.keyHint")}</span>
        <input className={`${inputClass} h-9 font-mono`} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={ps.hasKey && ps.keyHint ? t("seo.ps.keySaved", { mask: ps.keyHint }) : t("seo.ps.keyPlaceholder")} />
      </label>
      <div className="flex items-center gap-2">
        <button type="button" className={button("primary", "sm")} disabled={!!busy} onClick={() => onSave(key.trim())}>{busy === "pagespeed-key" && <Loader2 className="animate-spin" />} {t("seo.save")}</button>
        {ps.hasKey && !ps.sharedKey && <button type="button" className={button("outline", "sm")} disabled={!!busy} onClick={() => onSave("")}>{t("seo.ps.keyRemove")}</button>}
      </div>
    </div>
  );
}

function SettingsForm({ value, busy, onSave }: { value: SeoSettings; busy: boolean; onSave: (s: SeoSettings) => void }) {
  const [v, setV] = useState(value);
  return (
    <div className="flex flex-col gap-4">
      <label className={label}>
        {t("seo.aiChanges")}
        <Select value={v.approval} onChange={(approval) => setV({ ...v, approval: approval as SeoSettings["approval"] })} options={[{ value: "ask", label: t("seo.waitApproval") }, { value: "auto", label: t("seo.applyThem") }]} />
        <span className={hint}>{t("seo.ownEdits")}</span>
      </label>
      <label className={label}>
        {t("seo.checkSite")}
        <Select value={v.schedule} onChange={(schedule) => setV({ ...v, schedule: schedule as SeoSettings["schedule"] })} options={[{ value: "weekly", label: t("seo.everyWeek") }, { value: "daily", label: t("seo.everyDay") }, { value: "off", label: t("seo.onlyOnClick") }]} />
        <span className={hint}>{t("seo.scheduleHelp")}</span>
      </label>
      <label className={label}>
        {t("seo.aboutSite")}
        <textarea className={`${inputClass} min-h-28 py-2`} maxLength={2000} value={v.brief} onChange={(e) => setV({ ...v, brief: e.target.value })} placeholder={t("seo.briefPlaceholder")} />
      </label>
      <button type="button" className={`${button("primary")} self-start`} disabled={busy} onClick={() => onSave(v)}>{busy && <Loader2 className="animate-spin" />} {t("seo.save")}</button>
    </div>
  );
}
