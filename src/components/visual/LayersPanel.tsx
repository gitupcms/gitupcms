import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, GripVertical, Layers, Loader2, SlidersHorizontal, Trash2, X } from "lucide-react";
import { button, inputClass } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";
import { t, type Key } from "@/lib/i18n-react";
import { bodyKids, post, setLook, type Data, type Inserted, type Look } from "./ComponentsPanel";

const isComments = (label: string) => label === "GitupcmsComments";

// The width is a Tailwind max-w class in the component's `class`; none = the component's own default (48rem).
const WIDTHS: { value: string; label: Key; css: string }[] = [
  { value: "", label: "visual.width.default", css: "" },
  { value: "max-w-xl", label: "visual.width.narrow", css: "36rem" },
  { value: "max-w-5xl", label: "visual.width.wide", css: "64rem" },
  { value: "max-w-none", label: "visual.width.full", css: "none" },
];

/** Layers: the page body's blocks in order; drag one (or use the arrows) to move it, each move one commit to the page file. */
export default function LayersPanel({ api, page, doc, refresh, onMoved, onClose }: { api: string; page: string; doc: () => Document | null; refresh: number; onMoved: (r: Inserted) => void; onClose: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [draft, setDraft] = useState({ name: "", value: "" });
  // The comments' look lives in the site's comment settings (no commit): it is saved a moment after the last change.
  const comments = api.replace(/\/visual\/edit$/, "/comments");
  const [look, setLookState] = useState<Look | null>(null);
  const [lookError, setLookError] = useState("");
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hasComments = !!data?.blocks?.some((b) => isComments(b.label));
  useEffect(() => {
    if (!hasComments || look) return;
    post(comments, { action: "settings" }).then(
      (d) => setLookState({ theme: d.theme, primaryColor: d.primaryColor, radius: d.radius }),
      (e) => setLookError(e.message),
    );
  }, [hasComments, comments, look]);
  const changeLook = (patch: Partial<Look>) => {
    const next = { ...look!, ...patch };
    setLookState(next);
    setLookError("");
    if (!/^#[0-9a-f]{6}$/i.test(next.primaryColor)) return;
    setLook(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => post(comments, { action: "saveSettings", settings: next }).catch((e) => setLookError(e.message)), 500);
  };
  const dragged = useRef<number | null>(null);

  useEffect(() => {
    let live = true;
    setError("");
    post(api, { action: "blocks", page }).then(
      (d) => live && setData(d),
      (e) => live && (setData(null), setError(e.message)),
    );
    return () => void (live = false);
  }, [api, page, refresh]);

  /** One commit: block `i` removed from the page (its import too, when unused). */
  const remove = async (i: number) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await post(api, { action: "remove", page, index: i });
      onMoved({ name: t("visual.blockRemoved", { name: data!.blocks![i].label || t("visual.block") }), file: res.paths[0], undo: res.undo?.length ? res.undo : undefined, review: res.review });
    } catch (e: any) {
      setError(e.message);
    }
    setBusy(false);
  };

  const move = async (from: number, to: number) => {
    if (busy || to === from || to === from + 1) return;
    setBusy(true);
    setError("");
    try {
      const res = await post(api, { action: "move", page, from, to });
      onMoved({ name: t("visual.moved", { name: data!.blocks![from].label || t("visual.block") }), file: res.paths[0], undo: res.undo?.length ? res.undo : undefined, review: res.review });
    } catch (e: any) {
      setError(e.message);
    }
    setBusy(false);
  };

  // The width shows in the preview at once (its Tailwind class is only built after the commit).
  const showWidth = (cls: string) => {
    const w = widths.find((w) => w.value && cls.split(/\s+/).includes(w.value));
    // The site's own container class is real CSS already, so it goes on at once; Tailwind's max-w-* gets the same width inline.
    doc()?.querySelectorAll<HTMLElement>(".gitupcms-comments").forEach((el) => {
      if (data?.wrap) el.classList.toggle(data.wrap, cls.split(/\s+/).includes(data.wrap));
      el.style.maxWidth = w ? w.css : "";
    });
  };
  useEffect(() => {
    const c = data?.blocks?.find((b) => isComments(b.label))?.props.find((p) => p.name === "class");
    if (c) showWidth(c.value);
    // Not on every render: between a commit and the reload, data still holds the old class.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  /** One commit: attribute `name` of block `i` set to `value` (null removes it). The list reloads with the preview. */
  const setProp = async (i: number, name: string, value: string | null) => {
    if (busy || !name || value === (data!.blocks![i].props.find((p) => p.name === name)?.value ?? null)) return;
    if (name === "class") showWidth(value ?? "");
    setBusy(true);
    setError("");
    try {
      const res = await post(api, { action: "prop", page, index: i, name, value });
      onMoved({ name: t("visual.setProp", { prop: name, name: data!.blocks![i].label }), file: res.paths[0], undo: res.undo?.length ? res.undo : undefined, review: res.review });
      setDraft({ name: "", value: "" });
    } catch (e: any) {
      setError(e.message);
    }
    setBusy(false);
  };

  // Hovering a layer outlines its element in the preview (when the page's elements map to its blocks).
  const element = (i: number) => {
    const d = doc();
    return d && data?.blocks ? (bodyKids(d, data).mapped ? (bodyKids(d, data).kids[i] as HTMLElement) : null) : null;
  };
  const highlight = (i: number | null) => {
    const d = doc();
    d?.querySelectorAll("[data-gitupcms-layer]").forEach((e) => ((e as HTMLElement).style.outline = "", e.removeAttribute("data-gitupcms-layer")));
    const el = i == null ? null : element(i);
    if (el) (el.dataset.gitupcmsLayer = ""), (el.style.outline = "2px solid #3b82f6");
  };
  useEffect(() => () => highlight(null), [data]);

  const wrap = data?.wrap ?? "container";
  const widths = [...WIDTHS.slice(0, 3), { value: wrap, label: "visual.width.container" as Key, css: "none" }, WIDTHS[3]];
  const widthOf = (b: { props: { name: string; value: string }[] }) => (cls(b).includes(wrap) ? wrap : (WIDTHS.find((w) => w.value && cls(b).includes(w.value))?.value ?? ""));
  // Container = the site's class plus max-w-none, which lifts the component's own 48rem.
  const withWidth = (b: { props: { name: string; value: string }[] }, v: string) =>
    [...cls(b).filter((t) => !t.startsWith("max-w-") && t !== wrap), ...(v === wrap ? [wrap, "max-w-none"] : [v])].filter(Boolean).join(" ") || null;
  const cls = (b: { props: { name: string; value: string }[] }) => (b.props.find((p) => p.name === "class")?.value ?? "").split(/\s+/).filter(Boolean);
  const blocks = data?.blocks ?? [];
  const slot = (index: number) => ({
    onDragOver: (e: React.DragEvent) => dragged.current != null && (e.preventDefault(), setOver(index)),
    onDrop: (e: React.DragEvent) => (e.preventDefault(), setOver(null), dragged.current != null && move(dragged.current, index)),
  });

  return (
    <aside className="bg-background absolute top-3 right-3 bottom-3 z-10 flex w-80 max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-xl border shadow-lg" aria-label={t("visual.layers")}>
      <div className="flex items-center justify-between border-b px-3 py-2">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Layers className="size-4" /> {t("visual.layers")} {busy && <Loader2 className="size-3.5 animate-spin" />}
        </span>
        <button type="button" className={button("ghost", "icon")} aria-label={t("visual.closeLayers")} title={t("common.close")} onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3" onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}>
        {error && (
          <p role="alert" className="text-destructive text-xs">
            {error}
          </p>
        )}
        {!data ? (
          !error && <Loader2 className="text-muted-foreground mx-auto size-4 animate-spin" />
        ) : !data.blocks ? (
          <p className="text-muted-foreground text-xs">{t("visual.noLayers", { file: data.file })}</p>
        ) : (
          <>
            {!data.file.startsWith("src/pages/") && <p className="text-muted-foreground text-xs">{t("visual.rendersLayers", { file: data.file })}</p>}
            <ol className="flex flex-col" onMouseLeave={() => highlight(null)}>
              {blocks.map((b, i) => (
                <li key={`${i}-${b.label}`} {...slot(i)}>
                  <div className={`my-0.5 h-0.5 rounded ${over === i ? "bg-blue-500" : ""}`} />
                  <div
                    draggable={!busy}
                    onDragStart={(e) => ((dragged.current = i), e.dataTransfer.setData("text/plain", String(i)), (e.dataTransfer.effectAllowed = "move"))}
                    onDragEnd={() => ((dragged.current = null), setOver(null))}
                    onMouseEnter={() => highlight(i)}
                    onClick={() => element(i)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                    className="group hover:bg-muted flex cursor-grab items-center gap-1.5 rounded-lg border px-2 py-1.5 text-sm"
                  >
                    <GripVertical className="text-muted-foreground size-3.5 shrink-0" />
                    <span className="text-muted-foreground w-4 shrink-0 text-right text-[11px] tabular-nums">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-mono text-xs">{b.label || "…"}</span>
                    <span className="flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                      {b.component && (
                        <button type="button" className={button("ghost", "icon")} aria-label={t("visual.settingsOf", { name: b.label })} aria-expanded={open === i} title={t("visual.settings")} onClick={(e) => (e.stopPropagation(), setOpen(open === i ? null : i))}>
                          <SlidersHorizontal />
                        </button>
                      )}
                      <button type="button" className={button("ghost", "icon")} disabled={busy || i === 0} aria-label={t("visual.moveUpOf", { name: b.label })} title={t("visual.moveUp")} onClick={(e) => (e.stopPropagation(), move(i, i - 1))}>
                        <ChevronUp />
                      </button>
                      <button type="button" className={button("ghost", "icon")} disabled={busy || i === blocks.length - 1} aria-label={t("visual.moveDownOf", { name: b.label })} title={t("visual.moveDown")} onClick={(e) => (e.stopPropagation(), move(i, i + 2))}>
                        <ChevronDown />
                      </button>
                      <button type="button" className={`${button("ghost", "icon")} text-destructive hover:text-destructive`} disabled={busy} aria-label={t("visual.removeOf", { name: b.label })} title={t("visual.remove")} onClick={(e) => (e.stopPropagation(), remove(i))}>
                        <Trash2 />
                      </button>
                    </span>
                  </div>
                  {open === i && (
                    <div className="bg-muted/40 mt-1 flex flex-col gap-1.5 rounded-lg border p-2 text-xs" aria-label={t("visual.blockSettings", { name: b.label })}>
                      {isComments(b.label) && (
                        <label className="flex items-center justify-between gap-2">
                          {t("visual.width")}
                          <Select
                            size="sm"
                            className="w-32"
                            aria-label={t("visual.commentsWidth")}
                            disabled={busy}
                            value={widthOf(b)}
                            options={widths.map((w) => ({ ...w, label: t(w.label) }))}
                            onChange={(v) => setProp(i, "class", withWidth(b, v))}
                          />
                        </label>
                      )}
                      {isComments(b.label) &&
                        (look ? (
                          <>
                            <label className="flex items-center justify-between gap-2">
                              {t("visual.theme")}
                              <Select size="sm" className="w-32" aria-label={t("visual.commentsTheme")} value={look.theme} onChange={(v) => changeLook({ theme: v as Look["theme"] })} options={[{ value: "AUTO", label: t("visual.theme.auto") }, { value: "LIGHT", label: t("visual.theme.light") }, { value: "DARK", label: t("visual.theme.dark") }]} />
                            </label>
                            {/* The swatch sits at the panel's left edge: the browser's color picker opens to its right and stays on screen. */}
                            <div className="flex items-center gap-2">
                              <input type="color" aria-label={t("visual.pickColor")} className="h-7 w-8 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5" value={/^#[0-9a-f]{6}$/i.test(look.primaryColor) ? look.primaryColor : "#000000"} onChange={(e) => changeLook({ primaryColor: e.target.value })} />
                              <span className="flex-1">{t("visual.color")}</span>
                              <input className={`${inputClass} h-7 w-32 font-mono text-xs`} aria-label={t("visual.commentsColor")} value={look.primaryColor} maxLength={7} onChange={(e) => changeLook({ primaryColor: e.target.value })} />
                            </div>
                            <label className="flex items-center justify-between gap-2">
                              {t("visual.radius", { n: look.radius })}
                              <input type="range" min={0} max={24} aria-label={t("visual.commentsRadius")} className="w-32 accent-current" value={look.radius} onChange={(e) => changeLook({ radius: Number(e.target.value) })} />
                            </label>
                          </>
                        ) : (
                          lookError ? <p className="text-muted-foreground">{t("visual.lookError", { error: lookError === t("site.err.admin") ? t("visual.lookAdmins") : lookError })}</p> : <Loader2 className="text-muted-foreground size-3.5 animate-spin" />
                        ))}
                      {isComments(b.label) && look && lookError && <p role="alert" className="text-destructive">{lookError}</p>}
                      {b.props.map((p) => (
                        <label key={`${p.name}=${p.value}`} className="flex items-center gap-1.5">
                          <span className="w-16 shrink-0 truncate font-mono" title={p.name}>{p.name}</span>
                          <input className={inputClass} defaultValue={p.value} disabled={busy} aria-label={t("visual.propOf", { prop: p.name, name: b.label })} onBlur={(e) => e.target.value.trim() !== p.value.trim() && setProp(i, p.name, e.target.value.trim() || null)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
                        </label>
                      ))}
                      <form className="flex gap-1.5" onSubmit={(e) => (e.preventDefault(), setProp(i, draft.name.trim(), draft.value))}>
                        <input className={inputClass} placeholder={t("visual.propName")} value={draft.name} aria-label={t("visual.newPropName")} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                        <input className={inputClass} placeholder={t("visual.propValue")} value={draft.value} aria-label={t("visual.newPropValue")} onChange={(e) => setDraft({ ...draft, value: e.target.value })} />
                        <button type="submit" className={button("outline", "sm")} disabled={busy || !draft.name.trim()}>{t("visual.add")}</button>
                      </form>
                    </div>
                  )}
                </li>
              ))}
              <li {...slot(blocks.length)} className={`mt-0.5 h-6 rounded ${over === blocks.length ? "border-t-2 border-blue-500" : ""}`} />
            </ol>
            {!blocks.length && <p className="text-muted-foreground text-xs">{t("visual.emptyLayers")}</p>}
          </>
        )}
      </div>
    </aside>
  );
}
