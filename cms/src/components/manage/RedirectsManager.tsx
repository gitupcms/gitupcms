import { useState } from "react";
import { ArrowRight, Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { button, inputClass } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";
import { t, type Key } from "@/lib/i18n-react";

type Redirect = { from: string; to: string; status: number };
type Props = { api: string; configPath: string | null; sha: string | null; initial: Redirect[] };

const STATUS: [string, Key][] = [
  ["301", "redirects.permanent"],
  ["308", "redirects.permanentStrict"],
  ["302", "redirects.temporary"],
  ["307", "redirects.temporaryStrict"],
  ["303", "redirects.seeOther"],
];

const post = async (url: string, body: unknown) => {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({ error: t("members.unexpected") }));
  if (!res.ok) throw new Error(json.error);
  return json.data;
};

export default function RedirectsManager({ api, configPath, sha: initialSha, initial }: Props) {
  const [sha, setSha] = useState(initialSha);
  const [list, setList] = useState(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [query, setQuery] = useState("");
  // Index being edited; list.length means a new one.
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<Redirect>({ from: "", to: "", status: 301 });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error?: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(list) !== saved;

  const open = (i: number) => (setEditing(i), setDraft(list[i] ?? { from: "", to: "", status: 301 }));
  const keep = () => {
    if (editing === null || !draft.from.trim() || !draft.to.trim()) return;
    setList(editing < list.length ? list.map((r, i) => (i === editing ? draft : r)) : [...list, draft]);
    setEditing(null);
  };
  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      // The server points chains straight at their last page; show what it saved.
      const res = await post(`${api}/redirects`, { sha, redirects: list });
      setList(res.redirects);
      setSha(res.sha);
      setSaved(JSON.stringify(res.redirects));
      // The tab label lives in the Astro page; keep its count in step with what was saved.
      const tab = document.querySelector("[data-redirects-tab]");
      if (tab) tab.textContent = t("redirects.tab", { n: res.redirects.length });
      setMessage({ text: t("redirects.saved", { file: configPath ?? "astro.config" }) });
    } catch (e: any) {
      setMessage({ error: true, text: e.message });
    }
    setBusy(false);
  };

  const shown = list.map((r, i) => [r, i] as const).filter(([r]) => !query || `${r.from} ${r.to}`.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-64 max-w-full">
          <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
          <input aria-label={t("redirects.search")} placeholder={t("redirects.searchPh")} className={`${inputClass} h-9 pl-8`} value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="button" className={`${button("primary")} ml-auto`} onClick={() => open(list.length)}>
          <Plus /> {t("redirects.new")}
        </button>
      </div>

      {message && <p role="alert" className={`rounded-lg border px-3 py-2 text-sm ${message.error ? "border-destructive/40 text-destructive" : "text-muted-foreground"}`}>{message.text}</p>}

      {editing !== null && (
        <form className="flex flex-col gap-3 rounded-lg border p-4" onSubmit={(e) => (e.preventDefault(), keep())}>
          <p className="font-medium">{editing < list.length ? t("redirects.edit") : t("redirects.new")}</p>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              {t("redirects.source")}
              <input required autoFocus className={inputClass} placeholder="/old-page or /blog/[slug]" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t("redirects.destination")}
              <input required className={inputClass} placeholder="/new-page or /articles/[slug]" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
            </label>
            <div className="flex flex-col gap-1 text-sm">
              <span>{t("redirects.statusCode")}</span>
              <Select aria-label={t("redirects.statusCode")} options={STATUS.map(([value, key]) => ({ value, label: `${value} ${t(key)}` }))} value={String(draft.status)} onChange={(v) => setDraft({ ...draft, status: Number(v) })} className="w-full" />
            </div>
          </div>
          <p className="text-muted-foreground text-xs">{t("redirects.help")}</p>
          <div className="flex gap-2">
            <button type="submit" className={button("primary", "sm")}>{t("redirects.keep")}</button>
            <button type="button" className={button("ghost", "sm")} onClick={() => setEditing(null)}>{t("common.cancel")}</button>
          </div>
        </form>
      )}

      {!list.length && editing === null && <p className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">{t("redirects.none")}</p>}
      {shown.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {shown.map(([r, i]) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2 text-sm">
              <code className="min-w-0 truncate">{r.from}</code>
              <ArrowRight className="text-muted-foreground size-4 shrink-0" />
              <code className="text-muted-foreground min-w-0 truncate">{r.to}</code>
              <span className={`ml-auto shrink-0 rounded-full px-2 text-xs tabular-nums ${r.status === 301 || r.status === 308 ? "bg-blue-500/10 text-blue-500" : "bg-amber-500/10 text-amber-600"}`}>{r.status}</span>
              <button type="button" aria-label={t("redirects.editName", { name: r.from })} className={`${button("ghost", "icon")} text-sky-500 hover:bg-sky-500/10`} onClick={() => open(i)}>
                <Pencil />
              </button>
              <button type="button" aria-label={t("collection.deleteName", { name: r.from })} className={`${button("ghost", "icon")} text-destructive hover:bg-destructive/10`} onClick={() => setList(list.filter((_, j) => j !== i))}>
                <Trash2 />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={!dirty || busy} onClick={save} className={button("primary")}>
          {busy && <Loader2 className="animate-spin" />} {t("redirects.save")}
        </button>
        <p className="text-muted-foreground text-xs">{t("redirects.staticNote")}</p>
      </div>
    </div>
  );
}
