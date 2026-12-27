/**
 * Content tasks: what is to be written for a site, by whom and for when. They live here, not in the repo. A task can
 * hold an entry; saving, publishing or reviewing that entry moves its task (tasks never change the site themselves).
 */
import { db } from "./db.ts";
import { stageAfterSave, type EntryState, type Stage, type Task } from "./taskboard.ts";

db.exec(`CREATE TABLE IF NOT EXISTS content_task (
  owner TEXT NOT NULL COLLATE NOCASE,
  repo TEXT NOT NULL COLLATE NOCASE,
  n INTEGER NOT NULL,
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL,
  collection TEXT,
  slug TEXT,
  assignee TEXT,
  assignee_name TEXT,
  planned TEXT,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  PRIMARY KEY (owner, repo, n)
)`);

const COLS = "n, title, note, stage, collection, slug, assignee, assignee_name AS assigneeName, planned, created, updated";
const all = db.prepare(`SELECT ${COLS} FROM content_task WHERE owner = ? AND repo = ? ORDER BY updated DESC, n DESC`);
const one = db.prepare(`SELECT ${COLS} FROM content_task WHERE owner = ? AND repo = ? AND n = ?`);
const ofEntry = db.prepare(`SELECT ${COLS} FROM content_task WHERE owner = ? AND repo = ? AND collection = ? AND slug = ?`);
const insert = db.prepare(`INSERT INTO content_task (owner, repo, n, title, note, stage, collection, slug, assignee, assignee_name, planned, created, updated)
  VALUES (@owner, @repo, (SELECT COALESCE(MAX(n), 0) + 1 FROM content_task WHERE owner = @owner AND repo = @repo), @title, @note, @stage, @collection, @slug, @assignee, @assigneeName, @planned, @now, @now) RETURNING n`);
const write = db.prepare(`UPDATE content_task SET title = @title, note = @note, stage = @stage, collection = @collection, slug = @slug, assignee = @assignee,
  assignee_name = @assigneeName, planned = @planned, updated = @now WHERE owner = @owner AND repo = @repo AND n = @n`);
const drop = db.prepare("DELETE FROM content_task WHERE owner = ? AND repo = ? AND n = ?");

export type TaskFields = Omit<Task, "n" | "created" | "updated">;

export const listTasks = (owner: string, repo: string) => all.all(owner, repo) as Task[];
export const getTask = (owner: string, repo: string, n: number) => (one.get(owner, repo, n) as Task | undefined) ?? null;
export const addTask = (owner: string, repo: string, task: TaskFields) => (insert.get({ ...task, owner, repo, now: Date.now() }) as { n: number }).n;
/** Changes only the given fields. */
export const updateTask = (owner: string, repo: string, n: number, change: Partial<TaskFields>) => {
  const task = getTask(owner, repo, n);
  return !!task && write.run({ ...task, ...change, owner, repo, now: Date.now() }).changes > 0;
};
export const deleteTask = (owner: string, repo: string, n: number) => drop.run(owner, repo, n).changes > 0;

/** An entry was saved: its tasks follow. `n`: the task it was written for, when it is a new entry. */
export const entrySaved = (owner: string, repo: string, collection: string, slug: string, entry: EntryState, n?: number) => {
  if (n && getTask(owner, repo, n)) updateTask(owner, repo, n, { collection, slug });
  for (const task of ofEntry.all(owner, repo, collection, slug) as Task[]) {
    const stage = stageAfterSave(task.stage, entry);
    if (stage !== task.stage) updateTask(owner, repo, task.n, { stage });
  }
};
/** An entry is gone: its tasks stay, without it. One that was being written goes back to Ideas. */
export const entryGone = (owner: string, repo: string, collection: string, slug: string) => {
  for (const task of ofEntry.all(owner, repo, collection, slug) as Task[]) {
    const stage: Stage = task.stage === "closed" ? "closed" : "ideas";
    updateTask(owner, repo, task.n, { slug: null, stage });
  }
};
