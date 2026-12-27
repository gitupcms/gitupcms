/** Content tasks: stages, the calendar's days and what the board shows. No database here, so the browser can use it (see tasks.ts). */
export const STAGES = ["ideas", "draft", "review", "published", "closed"] as const;
export type Stage = (typeof STAGES)[number];
export const isStage = (v: unknown): v is Stage => STAGES.includes(v as Stage);

export type Task = {
  /** Its number on this site (#12). */
  n: number;
  title: string;
  note: string;
  stage: Stage;
  /** The collection it is written for, and its entry's file once there is one. */
  collection: string | null;
  slug: string | null;
  assignee: string | null;
  assigneeName: string | null;
  /** YYYY-MM-DD */
  planned: string | null;
  created: number;
  updated: number;
};

/** A real day written as YYYY-MM-DD. */
export const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const date = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === v;
};
/** Today where the person is, not in UTC. */
export const today = (now = new Date()) => [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
export const addDays = (day: string, n: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
};
/** The same day n months on, or that month's last day (31 January + 1 = 28 February). */
export const addMonths = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
};
/** The 7 days, from Monday, of the week a day is in. */
export const weekOf = (day: string) => {
  const monday = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};
/** Whole weeks, from Monday, that cover the month a day is in. */
export const monthOf = (day: string) => {
  const month = day.slice(0, 7);
  const days = weekOf(`${month}-01`);
  while (addDays(days[days.length - 1], 1).startsWith(month)) days.push(...weekOf(addDays(days[days.length - 1], 1)));
  return days;
};

/** Planned for a day that has passed and still not out. */
export const isLate = (task: Pick<Task, "planned" | "stage">, now: string) => !!task.planned && task.planned < now && task.stage !== "published" && task.stage !== "closed";

export const PLANNED = ["late", "week", "month", "none"] as const;
export type Filter = { collection: string; assignee: string; stage: string; planned: string };
export type Sort = "updated" | "planned" | "title";
/** The tasks to show. An empty filter shows all; assignee "none" is nobody's. */
export const pickTasks = (tasks: Task[], f: Filter, sort: Sort, now: string) => {
  const week = weekOf(now);
  return tasks
    .filter(
      (task) =>
        (!f.collection || task.collection === f.collection) &&
        (!f.assignee || (f.assignee === "none" ? !task.assignee : task.assignee === f.assignee)) &&
        (!f.stage || task.stage === f.stage) &&
        (!f.planned ||
          (f.planned === "none" && !task.planned) ||
          (f.planned === "late" && isLate(task, now)) ||
          (f.planned === "week" && week.includes(task.planned ?? "")) ||
          (f.planned === "month" && !!task.planned?.startsWith(now.slice(0, 7)))),
    )
    .sort((a, b) =>
      sort === "title"
        ? a.title.localeCompare(b.title)
        : sort === "planned"
          ? (a.planned ?? "9999").localeCompare(b.planned ?? "9999") || b.updated - a.updated
          : b.updated - a.updated || b.n - a.n,
    );
};

/** `ended`: its review was just published or discarded. */
export type EntryState = { draft: boolean; review: boolean; ended?: boolean };
/** Where a task goes when its entry is saved, published or sent to review. A card someone moved to Review stays there while its draft is edited. */
export const stageAfterSave = (stage: Stage, entry: EntryState): Stage => {
  if (stage === "closed") return stage;
  if (entry.review) return "review";
  if (!entry.draft) return "published";
  return stage === "review" && !entry.ended ? stage : "draft";
};
