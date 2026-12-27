import { useRef, useState, type KeyboardEvent } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, CircleX, FileText, KanbanSquare, Plus } from "lucide-react";
import { button, tabList, tabTrigger } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";
import { t, type Key } from "@/lib/i18n-react";
import { addDays, addMonths, isLate, monthOf, pickTasks, PLANNED, STAGES, today, weekOf, type Filter, type Sort, type Stage, type Task } from "@/lib/taskboard";
import TaskDialog, { type Editing } from "./TaskDialog";
import { dragCard, dropPlace, STAGE_LABEL, STAGE_TONE, type Call, type Choice } from "./shared";

type Props = { api: string; base: string; initial: Task[]; collections: Choice[]; people: Choice[]; canEdit: boolean };

const PLANNED_LABEL: Record<(typeof PLANNED)[number], Key> = { late: "tasks.late", week: "tasks.thisWeek", month: "tasks.thisMonth", none: "tasks.unplanned" };
const date = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(document.documentElement.lang || "en", { ...options, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

export default function TasksApp({ api, base, initial, collections, people, canEdit }: Props) {
  const [tasks, setTasks] = useState(initial);
  const [view, setView] = useState<"board" | "calendar">(new URLSearchParams(location.search).get("view") === "calendar" ? "calendar" : "board");
  const [filter, setFilter] = useState<Filter>({ collection: "", assignee: "", stage: "", planned: "" });
  const [sort, setSort] = useState<Sort>("updated");
  const [span, setSpan] = useState<"month" | "week">("month");
  const now = today();
  const [day, setDay] = useState(now);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [closedOpen, setClosedOpen] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean; href?: string } | null>(null);

  // An older answer must not undo what a later one, or a card just dropped, already shows.
  const last = useRef(0);
  const call: Call = async (body) => {
    const mine = body.action === "entries" ? 0 : ++last.current;
    const res = await fetch(`${api}/tasks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({ error: t("members.unexpected") }));
    if (!res.ok) throw new Error(json.error);
    if (json.data.tasks && mine === last.current) setTasks(json.data.tasks);
    return json.data;
  };
  const move = async (n: number, change: Partial<Pick<Task, "stage" | "planned">>) => {
    const task = tasks.find((x) => x.n === n);
    if (!task || Object.entries(change).every(([k, v]) => task[k as keyof Task] === v)) return;
    setMessage(null);
    setTasks((all) => all.map((x) => (x.n === n ? { ...x, ...change, updated: Date.now() } : x)));
    try {
      const r = await call({ action: "update", n, ...change });
      if (r.entryIsDraft) setMessage({ text: t("tasks.stillDraft", { name: task.title }), href: entryUrl(task) });
    } catch (e: any) {
      setMessage({ text: e.message, error: true });
      // Back to what is saved.
      await call({ action: "list" }).catch(() => setTasks((all) => all.map((x) => (x.n === n ? task : x))));
    }
  };

  const entryUrl = (task: Task) => `${base}/collection/${encodeURIComponent(task.collection!)}/edit/${task.slug!.split("/").map(encodeURIComponent).join("/")}`;
  const show = (next: typeof view) => {
    setView(next);
    history.replaceState(null, "", next === "calendar" ? "?view=calendar" : location.pathname);
  };
  const shown = pickTasks(tasks, view === "board" ? { ...filter, stage: "" } : filter, sort, now);
  const drop = (id: string, change: Partial<Pick<Task, "stage" | "planned">>) => (canEdit ? dropPlace(id, over, setOver, (n) => void move(n, change)) : {});
  const cardProps = (task: Task) => ({
    "data-task": task.n,
    role: "button",
    tabIndex: 0,
    draggable: canEdit,
    onDragStart: (e: React.DragEvent) => dragCard(e, task),
    onDragEnd: () => setOver(null),
    onClick: () => setEditing(task),
    onKeyDown: (e: KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setEditing(task)),
  });
  const labelOf = (name: string | null) => collections.find((c) => c.value === name)?.label ?? name;
  const focus = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

  const card = (task: Task) => (
    <div key={task.n} {...cardProps(task)} className={`bg-background flex cursor-pointer flex-col gap-2 rounded-lg border p-3 text-sm shadow-xs hover:shadow-sm ${focus}`}>
      <p className="font-medium break-words">
        <span className="text-muted-foreground font-normal">#{task.n}</span> {task.title}
      </p>
      {(task.collection || task.planned || task.assigneeName) && (
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs [&_svg]:size-3.5">
          {task.collection && (
            <span className="inline-flex items-center gap-1">
              {task.slug && <FileText aria-label={t("tasks.entry")} />} {labelOf(task.collection)}
            </span>
          )}
          {task.planned && (
            <span className={`inline-flex items-center gap-1 ${isLate(task, now) ? "text-destructive font-medium" : ""}`}>
              <CalendarDays aria-hidden="true" /> {date(task.planned, { day: "numeric", month: "short" })}
              {isLate(task, now) && <span className="sr-only">{t("tasks.late")}</span>}
            </span>
          )}
          {task.assigneeName && <span className="ml-auto truncate">{task.assigneeName}</span>}
        </div>
      )}
    </div>
  );

  const badge = (stage: Stage) => <span className={`inline-flex h-6 items-center rounded-md border px-2 text-sm font-medium ${STAGE_TONE[stage].chip}`}>{t(STAGE_LABEL[stage])}</span>;
  const dropTone = "data-over:ring-2 data-over:ring-ring";
  const board = (
    <div className="flex min-h-[calc(100dvh-11rem)] gap-4 overflow-x-auto p-0.5 pb-2">
      {STAGES.map((stage) => {
        const list = shown.filter((task) => task.stage === stage);
        if (stage === "closed" && !closedOpen)
          return (
            <button
              key={stage}
              type="button"
              data-stage={stage}
              aria-expanded={false}
              onClick={() => setClosedOpen(true)}
              {...drop(stage, { stage })}
              className={`text-muted-foreground flex w-11 shrink-0 flex-col items-center gap-2 rounded-xl py-3 text-sm ${STAGE_TONE.closed.column} ${dropTone} ${focus} [&_svg]:size-4`}
            >
              <CircleX aria-hidden="true" />
              <span className="rotate-180 [writing-mode:vertical-rl]">{t("tasks.closed")}</span>
              <span className="tabular-nums">{list.length}</span>
            </button>
          );
        return (
          <section key={stage} data-stage={stage} aria-label={t(STAGE_LABEL[stage])} {...drop(stage, { stage })} className={`flex min-w-52 flex-1 flex-col gap-2 rounded-xl p-3 ${STAGE_TONE[stage].column} ${dropTone}`}>
            <header className="flex h-8 items-center gap-2">
              {badge(stage)}
              <span className="text-muted-foreground text-sm tabular-nums">{list.length}</span>
              {stage === "closed" ? (
                <button type="button" className={`${button("ghost", "icon")} ml-auto`} aria-label={t("tasks.hideClosed")} title={t("tasks.hideClosed")} onClick={() => setClosedOpen(false)}>
                  <ChevronRight />
                </button>
              ) : (
                canEdit && (
                  <button type="button" className={`${button("ghost", "icon")} ml-auto`} aria-label={`${t("tasks.new")}: ${t(STAGE_LABEL[stage])}`} title={t("tasks.new")} onClick={() => setEditing({ stage })}>
                    <Plus />
                  </button>
                )
              )}
            </header>
            {list.map(card)}
            {!list.length && <p className="text-muted-foreground rounded-lg border border-dashed px-3 py-6 text-center text-xs">{stage === "ideas" ? t("tasks.noIdeas") : canEdit ? t("tasks.dropHere") : t("tasks.none")}</p>}
          </section>
        );
      })}
    </div>
  );

  const chip = (task: Task) => (
    <div
      key={task.n}
      {...cardProps(task)}
      title={`#${task.n} ${task.title}`}
      className={`flex cursor-pointer gap-1 rounded-md border px-1.5 py-1 text-xs font-medium ${STAGE_TONE[task.stage].chip} ${isLate(task, now) ? "border-destructive!" : ""} ${focus}`}
    >
      {task.stage === "published" && <Check className="mt-0.5 size-3 shrink-0" aria-label={t("collection.published")} />}
      <span className="line-clamp-2 min-w-0 break-words">{task.title}</span>
      {isLate(task, now) && <span className="sr-only">{t("tasks.late")}</span>}
    </div>
  );

  const days = span === "month" ? monthOf(day) : weekOf(day);
  const step = (n: number) => setDay(span === "month" ? addMonths(day, n) : addDays(day, n * 7));
  // Closed tasks only when asked for; what is out needs no day any more.
  const planned = shown.filter((task) => filter.stage || task.stage !== "closed");
  const unplanned = planned.filter((task) => !task.planned && (filter.stage || task.stage !== "published"));
  const heading = span === "month" ? date(day, { month: "long", year: "numeric" }) : `${date(days[0], { day: "numeric", month: "short" })} – ${date(days[6], { day: "numeric", month: "short", year: "numeric" })}`;
  const calendar = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-base font-medium first-letter:uppercase">{heading}</h2>
        <div className={tabList}>
          {(["month", "week"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={span === s} data-state={span === s ? "active" : undefined} className={tabTrigger} onClick={() => setSpan(s)}>
              {t(s === "month" ? "tasks.month" : "tasks.week")}
            </button>
          ))}
        </div>
        <button type="button" className={button("ghost")} disabled={days.includes(now) && (span === "week" || day.slice(0, 7) === now.slice(0, 7))} onClick={() => setDay(now)}>
          {t("tasks.today")}
        </button>
        <button type="button" className={button("ghost", "icon")} aria-label={t("tasks.earlier")} onClick={() => step(-1)}>
          <ChevronLeft />
        </button>
        <button type="button" className={button("ghost", "icon")} aria-label={t("tasks.later")} onClick={() => step(1)}>
          <ChevronRight />
        </button>
      </div>
      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="min-w-0 flex-1 overflow-x-auto rounded-xl border">
          <div className="grid min-w-[44rem] grid-cols-7">
            {days.slice(0, 7).map((d) => (
              <div key={d} className="text-muted-foreground border-b px-2 py-1.5 text-xs">
                {date(d, { weekday: "short" })}
              </div>
            ))}
            {days.map((d, i) => (
              <div
                key={d}
                data-day={d}
                {...drop(d, { planned: d })}
                className={`group/day flex flex-col gap-1 p-1.5 ${span === "month" ? "min-h-24" : "min-h-80"} ${i % 7 ? "border-l" : ""} ${i > 6 ? "border-t" : ""} ${span === "month" && d.slice(0, 7) !== day.slice(0, 7) ? "bg-muted/50 text-muted-foreground" : ""} data-over:bg-accent`}
              >
                <div className="flex h-6 items-center">
                  <time dateTime={d} aria-current={d === now ? "date" : undefined} className="aria-[current=date]:bg-foreground aria-[current=date]:text-background inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs tabular-nums">
                    {Number(d.slice(8))}
                  </time>
                  {canEdit && (
                    <button type="button" aria-label={t("tasks.addOn", { day: date(d, { day: "numeric", month: "long" }) })} className={`hover:bg-muted text-muted-foreground ml-auto inline-flex size-6 items-center justify-center rounded-md opacity-0 group-hover/day:opacity-100 focus-visible:opacity-100 [&_svg]:size-3.5 ${focus}`} onClick={() => setEditing({ stage: "ideas", planned: d })}>
                      <Plus />
                    </button>
                  )}
                </div>
                {planned.filter((task) => task.planned === d).map(chip)}
              </div>
            ))}
          </div>
        </div>
        <section data-day="none" aria-label={t("tasks.unplanned")} {...drop("none", { planned: null })} className="data-over:bg-accent flex shrink-0 flex-col gap-1.5 rounded-xl border p-2 lg:w-52">
          <p className="text-muted-foreground px-1 text-sm">
            {t("tasks.unplanned")} <span className="tabular-nums">{unplanned.length}</span>
          </p>
          {unplanned.map(chip)}
          {!unplanned.length && <p className="text-muted-foreground px-1 py-4 text-center text-xs">{t("tasks.allPlanned")}</p>}
        </section>
      </div>
    </div>
  );

  const pick = (key: keyof Filter, label: Key, options: Choice[]) => (
    <Select size="sm" aria-label={t(label)} className="min-w-32" value={filter[key]} onChange={(v) => setFilter((f) => ({ ...f, [key]: v }))} options={[{ value: "", label: t(label) }, ...options]} />
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className={tabList}>
          <button type="button" aria-pressed={view === "board"} data-state={view === "board" ? "active" : undefined} className={tabTrigger} onClick={() => show("board")}>
            <KanbanSquare /> {t("tasks.board")}
          </button>
          <button type="button" aria-pressed={view === "calendar"} data-state={view === "calendar" ? "active" : undefined} className={tabTrigger} onClick={() => show("calendar")}>
            <CalendarDays /> {t("tasks.calendar")}
          </button>
        </div>
        {view === "calendar" && pick("stage", "tasks.stage", STAGES.map((s) => ({ value: s, label: t(STAGE_LABEL[s]) })))}
        {pick("collection", "tasks.collection", collections)}
        {pick("assignee", "tasks.author", [...people, { value: "none", label: t("tasks.nobody") }])}
        {pick("planned", "tasks.planned", PLANNED.map((p) => ({ value: p, label: t(PLANNED_LABEL[p]) })))}
        <div className="ml-auto flex items-center gap-2">
          <Select
            size="sm"
            aria-label={t("media.sortBy")}
            className="min-w-36"
            value={sort}
            onChange={(v) => setSort(v as Sort)}
            options={[
              { value: "updated", label: t("tasks.lastUpdated") },
              { value: "planned", label: t("tasks.planned") },
              { value: "title", label: t("media.field.title") },
            ]}
          />
          {canEdit && (
            <button type="button" className={button("primary")} onClick={() => setEditing({ stage: "ideas" })}>
              <Plus /> {t("tasks.new")}
            </button>
          )}
        </div>
      </div>
      {message && (
        <p role={message.error ? "alert" : "status"} className={`rounded-lg border px-3 py-2 text-sm ${message.error ? "border-destructive/40 text-destructive" : ""}`}>
          {message.text}{" "}
          {message.href && (
            <a className="font-medium underline" href={message.href}>
              {t("review.openEntry")}
            </a>
          )}
        </p>
      )}
      {view === "board" ? board : calendar}
      {editing && <TaskDialog key={editing.n ?? "new"} editing={editing} base={base} collections={collections} people={people} canEdit={canEdit} call={call} onClose={() => setEditing(null)} />}
    </div>
  );
}
