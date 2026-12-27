import { useEffect, useState } from "react";
import { ExternalLink, Loader2, PenLine, Trash2 } from "lucide-react";
import { button, inputClass } from "@/components/ui/island";
import { Dialog } from "@/components/ui/dialog/react";
import { Select } from "@/components/ui/select/react";
import { t } from "@/lib/i18n-react";
import { STAGES, type Stage, type Task } from "@/lib/taskboard";
import DateField from "./DateField";
import { STAGE_LABEL, type Call, type Choice } from "./shared";

/** What a new task starts with (its column or its day), or the task to edit. */
export type Editing = Partial<Task> & { stage: Stage };
type Props = { editing: Editing; base: string; collections: Choice[]; people: Choice[]; canEdit: boolean; call: Call; onClose: () => void };

export default function TaskDialog({ editing, base, collections, people, canEdit, call, onClose }: Props) {
  const [start] = useState({
    title: editing.title ?? "",
    note: editing.note ?? "",
    stage: editing.stage,
    collection: editing.collection ?? "",
    slug: editing.slug ?? "",
    assignee: editing.assignee ?? "",
    planned: editing.planned ?? "",
  });
  const [form, setForm] = useState(start);
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [entries, setEntries] = useState<Choice[] | null>(null);
  const isNew = !editing.n;

  useEffect(() => {
    if (!form.collection || !canEdit) return setEntries(null);
    let stale = false;
    setEntries(null);
    call({ action: "entries", collection: form.collection }).then(
      (r) => !stale && setEntries((r.entries as { slug: string; title: string }[]).map((e) => ({ value: e.slug, label: e.title }))),
      () => !stale && setEntries([]),
    );
    return () => void (stale = true);
  }, [form.collection]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };
  const save = async () => {
    const r = await call({ action: isNew ? "add" : "update", n: editing.n, ...form });
    return editing.n ?? (r.n as number);
  };
  const write = () => run(async () => void (location.href = `${base}/collection/${encodeURIComponent(form.collection)}/new?task=${await save()}`));
  const remove = () => confirm(t("tasks.confirmDelete", { name: editing.title ?? "" })) && run(async () => (await call({ action: "delete", n: editing.n }), onClose()));

  const known = (choices: Choice[], value: string, label?: string | null) => (value && !choices.some((c) => c.value === value) ? [{ value, label: label ?? value }, ...choices] : choices);
  const disabled = !canEdit || busy;
  const field = "flex flex-col gap-1.5";
  return (
    <Dialog title={isNew ? t("tasks.new") : `#${editing.n}`} onClose={onClose} mayClose={() => !busy && (JSON.stringify(form) === JSON.stringify(start) || confirm(t("tasks.discard")))} className="sm:max-w-lg">
      <form className="grid gap-4" onSubmit={(e) => (e.preventDefault(), run(async () => (await save(), onClose())))}>
        <label className={field}>
          {t("media.field.title")}
          <input required autoFocus={isNew} maxLength={200} disabled={disabled} className={`${inputClass} h-9`} placeholder={t("tasks.titlePh")} value={form.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className={field}>
          {t("tasks.note")}
          <textarea maxLength={5000} disabled={disabled} className={`${inputClass} min-h-20 py-2`} placeholder={t("tasks.notePh")} value={form.note} onChange={(e) => set({ note: e.target.value })} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className={field}>
            <span>{t("tasks.stage")}</span>
            <Select aria-label={t("tasks.stage")} disabled={disabled} className="w-full" value={form.stage} onChange={(v) => set({ stage: v as Stage })} options={STAGES.map((s) => ({ value: s, label: t(STAGE_LABEL[s]) }))} />
          </div>
          <div className={field}>
            <span>{t("tasks.planned")}</span>
            <DateField label={t("tasks.planned")} disabled={disabled} value={form.planned} onChange={(planned) => set({ planned })} />
          </div>
          <div className={field}>
            <span>{t("tasks.author")}</span>
            <Select aria-label={t("tasks.author")} disabled={disabled} className="w-full" value={form.assignee} onChange={(assignee) => set({ assignee })} options={[{ value: "", label: t("tasks.nobody") }, ...known(people, form.assignee, editing.assigneeName)]} />
          </div>
          <div className={field}>
            <span>{t("tasks.collection")}</span>
            <Select aria-label={t("tasks.collection")} disabled={disabled} className="w-full" value={form.collection} onChange={(collection) => set({ collection, slug: "" })} options={[{ value: "", label: "—" }, ...known(collections, form.collection)]} />
          </div>
        </div>
        {form.collection && (
          <div className={field}>
            <span>{t("tasks.entry")}</span>
            <Select aria-label={t("tasks.entry")} disabled={disabled || !entries} className="w-full" value={form.slug} onChange={(slug) => set({ slug })} options={[{ value: "", label: entries || !canEdit ? t("tasks.noEntry") : t("tasks.loading") }, ...known(entries ?? [], form.slug)]} />
          </div>
        )}
        {canEdit && <p className="text-muted-foreground text-xs">{t(form.slug ? "tasks.entryHint" : form.collection ? "tasks.writeHint" : "tasks.collectionHint")}</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && !isNew && (
            <button type="button" disabled={busy} className={`${button("ghost", "icon")} text-destructive hover:bg-destructive/10`} aria-label={t("tasks.delete")} title={t("tasks.delete")} onClick={remove}>
              <Trash2 />
            </button>
          )}
          <span className="flex-1" />
          {editing.slug && form.slug === editing.slug && (
            <a className={button("outline")} href={`${base}/collection/${encodeURIComponent(form.collection)}/edit/${form.slug.split("/").map(encodeURIComponent).join("/")}`}>
              <ExternalLink /> {t("review.openEntry")}
            </a>
          )}
          {canEdit && form.collection && !form.slug && (
            <button type="button" disabled={busy || !form.title.trim()} className={button("outline")} onClick={write}>
              <PenLine /> {t("tasks.write")}
            </button>
          )}
          {canEdit && (
            <button type="submit" disabled={busy} className={button("primary")}>
              {busy && <Loader2 className="animate-spin" />} {t("tasks.save")}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
