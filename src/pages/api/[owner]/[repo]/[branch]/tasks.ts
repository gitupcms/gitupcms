/**
 * Content tasks: { action: "list" | "add" | "update" | "delete" | "entries", ... }. Everyone on the site sees them,
 * editors change them. Every change answers with the whole list, so a board open in two places catches up.
 */
import type { APIRoute } from "astro";
import { json, safeRelativePath } from "@/lib/api";
import { HttpError } from "@/lib/github";
import { loadSite, requireEditor, type Site } from "@/lib/site";
import { isDay, isStage, type Task } from "@/lib/taskboard";
import { addTask, deleteTask, getTask, listTasks, updateTask, type TaskFields } from "@/lib/tasks";
import { sitePeople } from "@/lib/workspaces";

/** The given fields, checked. Leaves out what the request leaves out. */
const fieldsOf = (site: Site, body: Record<string, unknown>, slugOf: string | null) => {
  const bad = (field: string) => new HttpError(site.t("tasks.err.field", { field }), 400);
  const out: Partial<TaskFields> = {};
  if ("title" in body) {
    out.title = String(body.title ?? "").trim().slice(0, 200);
    if (!out.title) throw new HttpError(site.t("tasks.err.title"), 400);
  }
  if ("note" in body) out.note = String(body.note ?? "").trim().slice(0, 5000);
  if ("stage" in body) {
    if (!isStage(body.stage)) throw bad("stage");
    out.stage = body.stage;
  }
  if ("planned" in body) {
    if (body.planned && !isDay(body.planned)) throw bad("planned");
    out.planned = body.planned ? String(body.planned) : null;
  }
  if ("assignee" in body) {
    const person = body.assignee ? sitePeople(site.member?.workspaceId ?? site.user.id, site.owner, site.repo).find((p) => p.id === body.assignee) : null;
    if (body.assignee && !person) throw bad("assignee");
    Object.assign(out, { assignee: person?.id ?? null, assigneeName: person?.name ?? null });
  }
  if ("collection" in body) {
    out.collection = body.collection ? site.getCollection(String(body.collection)).name : null;
    // Another collection: the entry it had isn't in it.
    out.slug = null;
  }
  if ("slug" in body) {
    out.slug = body.slug ? safeRelativePath(body.slug) : null;
    const collection = out.collection ?? slugOf;
    if (out.slug && (!collection || !site.sha(`${site.getCollection(collection).path}/${out.slug}`))) throw bad("slug");
  }
  return out;
};

export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    const body = await ctx.request.json();
    const { owner, repo } = site;
    const list = () => ({ tasks: listTasks(owner, repo) });
    if (body.action === "list") return list();
    requireEditor(site);
    const found = () => getTask(owner, repo, Number(body.n)) ?? (() => { throw new HttpError(site.t("tasks.err.gone"), 404); })();
    switch (body.action) {
      case "add": {
        const fields = fieldsOf(site, { title: "", ...body }, null);
        const n = addTask(owner, repo, { title: "", note: "", stage: "ideas", collection: null, slug: null, assignee: null, assigneeName: null, planned: null, ...fields });
        return { n, ...list() };
      }
      case "update": {
        const task = found();
        // The form sends every field. One that didn't change isn't checked again: its entry may still be in review, its author gone.
        const changed = Object.fromEntries(Object.entries(body).filter(([k, v]) => (v || null) !== (task[k as keyof Task] || null)));
        const fields = fieldsOf(site, changed, task.collection);
        updateTask(owner, repo, task.n, fields);
        // A card in Published whose entry is still a draft: the board says so, it doesn't publish by itself.
        const now = getTask(owner, repo, task.n)!;
        const entry = fields.stage === "published" && now.collection && now.slug ? await site.getEntry(site.getCollection(now.collection), now.slug).catch(() => null) : null;
        return { ...list(), entryIsDraft: entry?.data.draft === true };
      }
      case "delete":
        deleteTask(owner, repo, found().n);
        return list();
      case "entries": {
        const c = site.getCollection(String(body.collection ?? ""));
        return { entries: (await site.listEntries(c)).slice(0, 500).map((e) => ({ slug: e.slug, title: String(e.data[c.primary] || e.slug) })) };
      }
    }
    throw new HttpError(site.t("visual.err.unknownAction"), 400);
  });
