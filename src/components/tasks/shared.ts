import type { DragEvent } from "react";
import type { Key } from "@/lib/i18n-react";
import type { Stage, Task } from "@/lib/taskboard";

export type Choice = { value: string; label: string };
/** A YYYY-MM-DD day in the admin's language. */
export const date = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(document.documentElement.lang || "en", { ...options, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
/** Sends an action to the tasks API; a changed list is shown at once. */
export type Call = (body: Record<string, unknown>) => Promise<Record<string, unknown>>;

export const STAGE_LABEL: Record<Stage, Key> = { ideas: "tasks.ideas", draft: "collection.draft", review: "tasks.review", published: "collection.published", closed: "tasks.closed" };
/** Each stage's color: its column, and its badge and cards in the calendar. */
export const STAGE_TONE: Record<Stage, { column: string; chip: string }> = {
  ideas: { column: "bg-amber-500/8", chip: "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300" },
  draft: { column: "bg-sky-500/8", chip: "border-sky-500/40 bg-sky-500/15 text-sky-800 dark:text-sky-300" },
  review: { column: "bg-violet-500/8", chip: "border-violet-500/40 bg-violet-500/15 text-violet-800 dark:text-violet-300" },
  published: { column: "bg-emerald-500/8", chip: "border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" },
  closed: { column: "bg-muted/60", chip: "bg-muted text-muted-foreground" },
};

/** HTML drag and drop: the dragged card's number, under our own type so files and texts dropped here do nothing. */
const TYPE = "application/x-gitupcms-task";
export const dragCard = (e: DragEvent, task: Task) => {
  e.dataTransfer.setData(TYPE, String(task.n));
  e.dataTransfer.effectAllowed = "move";
};
/** Props of a place cards can be dropped on. `over`: the place under the pointer now. */
export const dropPlace = (id: string, over: string | null, setOver: (id: string | null) => void, onDrop: (n: number) => void) => ({
  "data-over": over === id || undefined,
  onDragOver: (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (over !== id) setOver(id);
  },
  onDragLeave: (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
  },
  onDrop: (e: DragEvent) => {
    const n = Number(e.dataTransfer.getData(TYPE));
    setOver(null);
    if (!n) return;
    e.preventDefault();
    onDrop(n);
  },
});
