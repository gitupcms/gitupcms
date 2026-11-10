import { useEffect, useRef, useState } from "react";
import { Blocks, GripVertical, Loader2, Plus, X } from "lucide-react";
import { button, inputClass, sectionLabel } from "@/components/ui/island";

export type Data = { file: string; blocks: { label: string; props: { name: string; value: string }[] }[] | null; container: string | null; wrap?: string; components: { path: string; missing: string[]; plugin?: string }[] };
export type Inserted = { name: string; file: string; undo?: { path: string; before: string | null; after: string | null }[]; review?: { number: number; url: string } };

/** The preview's elements for a page's body blocks: the body element's children, when their count matches the blocks. */
export const bodyKids = (d: Document, data: Pick<Data, "blocks" | "container">) => {
  const found = data.container ? d.querySelectorAll(data.container) : [];
  const body = found.length === 1 ? found[0] : null;
  const kids = body ? [...body.children].filter((e) => !/^(SCRIPT|STYLE|TEMPLATE|LINK)$/.test(e.tagName)) : [];
  return { body, kids, mapped: !!body && kids.length === (data.blocks?.length ?? -1) };
};

const nameOf = (path: string) => path.split("/").pop()!.replace(/\.astro$/, "");
const DROP_LINE = "position:fixed;height:3px;background:#3b82f6;border-radius:2px;pointer-events:none;z-index:2147483647;box-shadow:0 0 0 2px #fff";

/**
 * Add to canvas: the site's Astro components (src/components, less the layout's header, footer …), dragged onto the
 * preview or between the page body's blocks; each drop is one commit to the page file.
 */
export default function ComponentsPanel({ api, page, doc, refresh, onInserted, onClose }: { api: string; page: string; doc: () => Document | null; refresh: number; onInserted: (r: Inserted) => void; onClose: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [over, setOver] = useState<number | null>(null);
  const dragged = useRef<string | null>(null);

  useEffect(() => {
    let live = true;
    setError("");
    post(api, { action: "blocks", page }).then(
      (d) => live && setData(d),
      (e) => live && (setData(null), setError(e.message)),
    );
    return () => void (live = false);
  }, [api, page, refresh]);

  const insert = async (component: string, index: number) => {
    setBusy(true);
    setError("");
    try {
      const res = await post(api, { action: "insert", page, component, index });
      onInserted({ name: nameOf(component), file: res.paths[0], undo: res.undo?.length ? res.undo : undefined, review: res.review });
    } catch (e: any) {
      setError(e.message);
    }
    setBusy(false);
  };

  // Drops on the preview itself: the body element's children are the page's blocks when their count matches.
  // shortcut: a block that renders several elements (or none) breaks the match; drops then go to the end of the body.
  useEffect(() => {
    const d = doc();
    if (!d?.body || !data?.blocks) return;
    const { body, kids, mapped } = bodyKids(d, data);
    const line = d.createElement("div");
    line.setAttribute("style", `${DROP_LINE};display:none`);
    d.body.append(line);
    const at = (y: number) => {
      if (!mapped) return { index: data.blocks!.length, y: (body ?? d.body).getBoundingClientRect().bottom };
      const i = kids.findIndex((k) => y < k.getBoundingClientRect().top + k.getBoundingClientRect().height / 2);
      const index = i < 0 ? kids.length : i;
      const r = (kids[index] ?? kids.at(-1) ?? body!).getBoundingClientRect();
      return { index, y: kids[index] ? r.top : r.bottom };
    };
    const onOver = (ev: DragEvent) => {
      if (!dragged.current) return;
      ev.preventDefault();
      const { y } = at(ev.clientY);
      const r = (body ?? d.body).getBoundingClientRect();
      line.style.display = "block";
      Object.assign(line.style, { top: `${Math.max(0, y - 1)}px`, left: `${r.left}px`, width: `${r.width}px` });
    };
    const onLeave = (ev: DragEvent) => !ev.relatedTarget && (line.style.display = "none");
    const onDrop = (ev: DragEvent) => {
      line.style.display = "none";
      if (!dragged.current) return;
      ev.preventDefault();
      void insert(dragged.current, at(ev.clientY).index);
    };
    d.addEventListener("dragover", onOver);
    d.addEventListener("dragleave", onLeave);
    d.addEventListener("drop", onDrop);
    return () => (d.removeEventListener("dragover", onOver), d.removeEventListener("dragleave", onLeave), d.removeEventListener("drop", onDrop), line.remove());
  }, [data, refresh]);

  const shown = (data?.components ?? []).filter((c) => !query.trim() || c.path.toLowerCase().includes(query.trim().toLowerCase()));
  const slot = (index: number) => ({
    onDragOver: (e: React.DragEvent) => dragged.current && (e.preventDefault(), setOver(index)),
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => (e.preventDefault(), setOver(null), dragged.current && insert(dragged.current, index)),
  });

  return (
    <aside className="bg-background absolute top-3 bottom-3 left-3 z-10 flex w-72 flex-col overflow-hidden rounded-xl border shadow-lg" aria-label="Components">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Blocks className="size-4" /> Add to page {busy && <Loader2 className="size-3.5 animate-spin" />}
        </span>
        <button type="button" className={button("ghost", "icon")} aria-label="Close components" title="Close" onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {error && (
          <p role="alert" className="text-destructive text-xs">
            {error}
          </p>
        )}
        {!data ? (
          !error && <Loader2 className="text-muted-foreground mx-auto size-4 animate-spin" />
        ) : !data.blocks ? (
          <p className="text-muted-foreground text-xs">{data.file} has no layout body (it is one component): add components inside that component, or start a new page from Pages.</p>
        ) : (
          <>
            {!data.file.startsWith("src/pages/") && <p className="text-muted-foreground text-xs">This page renders {data.file}: components go there, so every page using it (each language) gets them.</p>}
            <input aria-label="Search components" placeholder="Search components" className={`${inputClass} h-8`} value={query} onChange={(e) => setQuery(e.target.value)} />
            <ul className="grid grid-cols-1 gap-1">
              {shown.map((c) => (
                <li
                  key={c.path}
                  draggable={!c.missing.length && !busy}
                  onDragStart={(e) => ((dragged.current = c.path), e.dataTransfer.setData("text/plain", c.path), (e.dataTransfer.effectAllowed = "copy"))}
                  onDragEnd={() => ((dragged.current = null), setOver(null))}
                  title={c.missing.length ? `Needs ${c.missing.join(", ")}: ask the AI to add it.` : "Drag onto the page, or add at the end"}
                  className={`flex min-w-0 items-center gap-2 rounded-lg border px-2 py-1.5 ${c.missing.length ? "opacity-50" : "hover:bg-muted cursor-grab"}`}
                >
                  <GripVertical className="text-muted-foreground size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-sm">
                      <span className="truncate">{nameOf(c.path)}</span>
                      {c.plugin ? (
                        <span className="rounded border px-1 text-[10px] font-medium text-blue-600 dark:text-blue-400">PLUGIN</span>
                      ) : (
                        <span className="rounded border px-1 text-[10px] font-medium text-orange-600 dark:text-orange-400">ASTRO</span>
                      )}
                    </span>
                    <span className="text-muted-foreground block truncate text-[11px]">{c.plugin ? `${c.plugin} plugin · adds ${c.path}` : c.missing.length ? `needs ${c.missing.join(", ")}` : c.path}</span>
                  </span>
                  {!c.missing.length && (
                    <button type="button" className={button("ghost", "icon")} disabled={busy} aria-label={`Add ${nameOf(c.path)} at the end`} title="Add at the end" onClick={() => insert(c.path, data.blocks!.length)}>
                      <Plus />
                    </button>
                  )}
                </li>
              ))}
              {!shown.length && <li className="text-muted-foreground text-xs">{data.components.length ? "No components match." : "No components in src/components."}</li>}
            </ul>
            <div>
              <p className={`${sectionLabel} mb-1`}>Page body</p>
              <ol className="grid grid-cols-1 text-xs">
                {data.blocks.map((b, i) => (
                  <li key={i}>
                    <div {...slot(i)} className={`h-2 rounded ${over === i ? "bg-blue-500" : ""}`} />
                    <div {...slot(i)} className="text-muted-foreground truncate rounded-md border px-2 py-1 font-mono">
                      {b.label || "…"}
                    </div>
                  </li>
                ))}
                <li {...slot(data.blocks.length)} className={`text-muted-foreground mt-1 rounded-md border border-dashed px-2 py-2 text-center ${over === data.blocks.length ? "border-blue-500 text-blue-500" : ""}`}>
                  {data.blocks.length ? "Drop here to add at the end" : "Empty body: drop a component here or on the page"}
                </li>
              </ol>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

export type Look = { theme: "AUTO" | "LIGHT" | "DARK"; primaryColor: string; radius: number };

/** The preview runs no scripts, so the comments widget is drawn from here: its sample thread in the site's look (Layers sets it). */
let drawn: (() => void)[] = [];
let shown: Document | null = null;
let look: Look = { theme: "AUTO", primaryColor: "#2563eb", radius: 8 };
export const drawComments = (d: Document) => {
  // The previous page's widgets go with it.
  drawn.forEach((stop) => stop());
  drawn = [];
  shown = d;
  const els = [...d.querySelectorAll<HTMLElement>("[data-gitupcms-comments], [data-gitupcms-comments]")];
  if (!els.length) return;
  const theme = look.theme === "AUTO" ? (d.documentElement.classList.contains("dark") ? "DARK" : "LIGHT") : look.theme;
  const draw = () => (drawn = els.flatMap((el) => window.GitupcmsComments?.preview(el, { ...look, theme }) ?? []));
  if (window.GitupcmsComments) return draw();
  let script = document.querySelector<HTMLScriptElement>("script[data-gitupcms-preview]");
  if (!script) (script = Object.assign(document.createElement("script"), { src: "/comments/embed.js", async: true })), (script.dataset.gitupcmsPreview = ""), document.head.append(script);
  script.addEventListener("load", draw, { once: true });
};
export const setLook = (next: Look) => {
  look = next;
  if (shown?.defaultView) drawComments(shown);
};

export const post = async (url: string, body: unknown) => {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({ error: "Unexpected response." }));
  if (!res.ok) throw new Error(json.error ?? res.statusText);
  return json.data;
};
