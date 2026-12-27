import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addDays, addMonths, isDay, isLate, monthOf, pickTasks, stageAfterSave, today, weekOf, type Task } from "./taskboard.ts";

process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "gitupcms-")), "test.db");
const db = await import("./tasks.ts");

const fields = { title: "Roof guide", note: "", stage: "ideas" as const, collection: null, slug: null, assignee: null, assigneeName: null, planned: null };
const task = (over: Partial<Task>): Task => ({ ...fields, n: 1, created: 0, updated: 0, ...over });

test("a day is a real date", () => {
  assert.equal(isDay("2028-02-29"), true);
  for (const bad of ["2026-02-29", "2026-13-01", "2026-1-1", "", null, "2026-01-01T00:00"]) assert.equal(isDay(bad), false, String(bad));
  assert.equal(today(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("a month is whole weeks from Monday, and moving a month keeps to its days", () => {
  const december = monthOf("2026-12-09");
  assert.equal(december[0], "2026-11-30");
  assert.equal(december.at(-1), "2027-01-03");
  assert.equal(december.length, 35);
  assert.equal(monthOf("2027-02-10").length, 28); // Starts on a Monday and ends on a Sunday.
  assert.equal(monthOf("2026-08-01").length, 42);
  assert.deepEqual(weekOf("2027-01-03"), december.slice(-7));
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2026-01-15", -1), "2025-12-15");
});

test("late is a passed day that is not out yet", () => {
  assert.equal(isLate(task({ planned: "2026-12-08" }), "2026-12-09"), true);
  assert.equal(isLate(task({ planned: "2026-12-09" }), "2026-12-09"), false);
  assert.equal(isLate(task({ planned: "2026-12-08", stage: "published" }), "2026-12-09"), false);
  assert.equal(isLate(task({}), "2026-12-09"), false);
});

test("filters and order", () => {
  const list = [task({ n: 1, title: "B", updated: 3, planned: "2026-12-08", assignee: "u1" }), task({ n: 2, title: "A", updated: 1, planned: "2026-12-20" }), task({ n: 3, title: "C", updated: 2, collection: "blog" })];
  const none = { collection: "", assignee: "", stage: "", planned: "" };
  const ns = (f: Partial<typeof none>, sort: "updated" | "planned" | "title" = "updated") => pickTasks(list, { ...none, ...f }, sort, "2026-12-09").map((x) => x.n);
  assert.deepEqual(ns({}), [1, 3, 2]);
  assert.deepEqual(ns({}, "planned"), [1, 2, 3]);
  assert.deepEqual(ns({}, "title"), [2, 1, 3]);
  assert.deepEqual(ns({ assignee: "u1" }), [1]);
  assert.deepEqual(ns({ assignee: "none" }), [3, 2]);
  assert.deepEqual(ns({ collection: "blog" }), [3]);
  assert.deepEqual([ns({ planned: "late" }), ns({ planned: "week" }), ns({ planned: "month" }), ns({ planned: "none" })], [[1], [1], [1, 2], [3]]);
});

test("a task follows its entry, but a closed one and a draft under review stay", () => {
  assert.equal(stageAfterSave("ideas", { draft: true, review: false }), "draft");
  assert.equal(stageAfterSave("review", { draft: true, review: false }), "review");
  assert.equal(stageAfterSave("review", { draft: true, review: false, ended: true }), "draft");
  assert.equal(stageAfterSave("published", { draft: true, review: false }), "draft");
  assert.equal(stageAfterSave("draft", { draft: false, review: false }), "published");
  assert.equal(stageAfterSave("ideas", { draft: false, review: true }), "review");
  assert.equal(stageAfterSave("closed", { draft: false, review: false }), "closed");
});

test("numbers count per site; a change touches only its fields and its site", () => {
  assert.equal(db.addTask("Acme", "One", fields), 1);
  assert.equal(db.addTask("acme", "ONE", { ...fields, note: "keep" }), 2);
  assert.equal(db.addTask("Acme", "Two", fields), 1);
  assert.equal(db.updateTask("Acme", "One", 2, { stage: "review" }), true);
  assert.deepEqual([db.getTask("Acme", "One", 2)!.stage, db.getTask("Acme", "One", 2)!.note, db.getTask("Acme", "Two", 1)!.stage], ["review", "keep", "ideas"]);
  assert.equal(db.updateTask("Acme", "Two", 2, { stage: "draft" }), false);
  assert.equal(db.deleteTask("Acme", "Two", 1), true);
  assert.equal(db.listTasks("Acme", "One").length, 2);
});

test("a new entry joins the task it was written for; a deleted one leaves it", () => {
  const n = db.addTask("Acme", "Blog", fields);
  db.entrySaved("Acme", "Blog", "posts", "a.md", { draft: true, review: false }, n);
  assert.deepEqual([db.getTask("Acme", "Blog", n)!.slug, db.getTask("Acme", "Blog", n)!.stage], ["a.md", "draft"]);
  db.entrySaved("Acme", "Blog", "posts", "a.md", { draft: false, review: false });
  assert.equal(db.getTask("Acme", "Blog", n)!.stage, "published");
  db.entrySaved("Acme", "Blog", "posts", "other.md", { draft: true, review: false }, 99);
  db.entryGone("Acme", "Blog", "posts", "a.md");
  assert.deepEqual([db.getTask("Acme", "Blog", n)!.slug, db.getTask("Acme", "Blog", n)!.stage], [null, "ideas"]);
});
