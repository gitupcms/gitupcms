/**
 * Feedback, as an AI Editor panel: "Select element" on the preview, say what to change. Pins show on the page as
 * numbered badges and in the list, each checked against the preview (its element's text changed: the fix is there).
 * Clients (viewers too) leave them; the agency fixes them right here (Edit content, AI) or copies a prompt for its
 * coding agent, then marks them done.
 */
import { useEffect, useRef, useState } from "react";
import { Check, Copy, Crosshair, ExternalLink, Loader2, Trash2, Undo2, X } from "lucide-react";
import { button, inputClass, tabList, tabTrigger } from "@/components/ui/island";
import { post } from "@/lib/post";
import type { Pin } from "@/lib/feedback";
import { timeAgo } from "@/lib/time";
import { t, type Key } from "@/lib/i18n-react";

type Seen = "changed" | "matches" | "gone";
const SEEN: Record<Seen, { label: Key; tone: string }> = {
  changed: { label: "visual.fb.changed", tone: "text-emerald-600 dark:text-emerald-400" },
  matches: { label: "visual.fb.matches", tone: "text-sky-600 dark:text-sky-400" },
  gone: { label: "visual.fb.gone", tone: "text-amber-600 dark:text-amber-400" },
};
// Own attributes, so the editor's AI picks and hover outlines don't clear them (or the other way round).
const STYLE = `[data-gitupcms-fb-hover]{outline:2px dashed #8b5cf6!important;outline-offset:2px!important;cursor:crosshair!important}
[data-gitupcms-fb-picked]{outline:2px solid #8b5cf6!important;outline-offset:2px!important}
[data-gitupcms-pin]{position:absolute;z-index:2147483646;transform:translate(-50%,-50%);min-width:22px;height:22px;padding:0 5px;border-radius:999px;border:2px solid #fff;background:#7c3aed;color:#fff;font:600 11px/18px system-ui,sans-serif;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.3);cursor:pointer;pointer-events:auto}
[data-gitupcms-pin][data-done]{background:#71717a}
[data-gitupcms-pin][data-active]{box-shadow:0 0 0 4px rgba(124,58,237,.35)}`;

const squash = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
/** What a pin remembers of its element: an image's address, else its text. */
const snippetOf = (el: Element) => (el.tagName === "IMG" ? (el.getAttribute("src") ?? "") : squash(el.textContent).slice(0, 300));
/** body > main > section:nth-of-type(2) > h1 — stable while the page's structure is. */
const cssPath = (el: Element) => {
  const parts: string[] = [];
  for (let n: Element | null = el; n && n.tagName !== "BODY" && n.parentElement; n = n.parentElement) {
    const same = [...n.parentElement.children].filter((c) => c.tagName === n!.tagName);
    parts.unshift(same.length > 1 ? `${n.tagName.toLowerCase()}:nth-of-type(${same.indexOf(n) + 1})` : n.tagName.toLowerCase());
  }
  return ["body", ...parts].join(" > ");
};
const openTag = (el: Element) => {
  const html = el.cloneNode(false) as Element;
  [...html.attributes].filter((a) => a.name.startsWith("data-gitupcms") || a.name === "contenteditable").forEach((a) => html.removeAttribute(a.name));
  return html.outerHTML.replace(/<\/[^>]+>$/, "").slice(0, 300);
};
const find = (d: Document, selector: string) => {
  try {
    return d.querySelector(selector);
  } catch {
    return null;
  }
};

type Props = { api: string; page: string; doc: () => Document | null; refresh: number; go: (path: string) => void; onClose: () => void };

export default function FeedbackPanel({ api, page, doc, refresh, go, onClose }: Props) {
  const [data, setData] = useState<{ pins: (Pin & { mine: boolean })[]; me: string; canEdit: boolean; canAdmin: boolean } | null>(null);
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState<{ el: Element; note: string } | null>(null);
  const [seen, setSeen] = useState<Record<number, Seen>>({});
  const [active, setActive] = useState<number | null>(null);
  const [tab, setTab] = useState<"open" | "done">("open");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const live = useRef({ picking, pins: [] as Pin[], page });
  live.current = { picking, pins: data?.pins ?? [], page };

  const load = () => post(`${api}/feedback`, { action: "list" }).then(setData, (e) => setMessage({ error: true, text: e.message }));
  useEffect(() => void load(), []);
  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setMessage(null);
    try {
      await fn();
      await load();
    } catch (e: any) {
      setMessage({ error: true, text: e.message });
    }
    setBusy(null);
  };

  /** Pins of this page as badges on their elements, and whether each element still shows what it did. */
  const drawPins = () => {
    const d = doc();
    if (!d?.documentElement) return;
    d.querySelectorAll("[data-gitupcms-pins]").forEach((e) => e.remove());
    // On <html>, not <body>, so it doesn't shift the nth-of-type paths of body's children.
    const layer = d.createElement("div");
    layer.setAttribute("data-gitupcms-pins", "");
    layer.setAttribute("style", "position:absolute;top:0;left:0;width:0;height:0;pointer-events:none");
    const next: Record<number, Seen> = {};
    for (const p of live.current.pins.filter((p) => p.path === live.current.page)) {
      const el = find(d, p.selector);
      next[p.id] = !el ? "gone" : snippetOf(el) === p.snippet ? "matches" : "changed";
      if (!el) continue;
      // Top-left corner: the panel covers the preview's right side.
      const r = el.getBoundingClientRect();
      const b = d.createElement("button");
      b.type = "button";
      b.textContent = `F${p.id}`;
      b.setAttribute("data-gitupcms-pin", String(p.id));
      if (p.status === "done") b.setAttribute("data-done", "");
      if (p.id === active) b.setAttribute("data-active", "");
      Object.assign(b.style, { top: `${r.top + d.defaultView!.scrollY}px`, left: `${Math.max(r.left + d.defaultView!.scrollX, 14)}px` });
      layer.append(b);
    }
    d.documentElement.append(layer);
    setSeen((s) => ({ ...s, ...next }));
  };
  useEffect(drawPins, [data, page, refresh, active]);

  // Each preview load: styles, and listeners on its window. Capture on the window runs before the editor's own
  // (on the document), so picking and badge clicks don't also select, edit or follow links.
  useEffect(() => {
    const d = doc();
    const w = d?.defaultView;
    if (!d?.head || !w) return;
    const style = d.createElement("style");
    style.textContent = STYLE;
    d.head.append(style);
    const off = new AbortController();
    const opts = { capture: true, signal: off.signal };
    let hovered: Element | null = null;
    w.addEventListener(
      "mouseover",
      (ev) => {
        hovered?.removeAttribute("data-gitupcms-fb-hover");
        hovered = null;
        const t = ev.target as Element;
        if (!live.current.picking || !t?.tagName || t.closest("[data-gitupcms-pins]") || t === d.body) return;
        ev.stopImmediatePropagation();
        hovered = t;
        t.setAttribute("data-gitupcms-fb-hover", "");
      },
      opts,
    );
    w.addEventListener(
      "click",
      (ev) => {
        const t = ev.target as Element;
        if (!t?.tagName) return;
        const badge = t.closest("[data-gitupcms-pin]");
        if (!badge && !live.current.picking) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (badge) return setActive(Number(badge.getAttribute("data-gitupcms-pin")));
        t.removeAttribute("data-gitupcms-fb-hover");
        d.querySelectorAll("[data-gitupcms-fb-picked]").forEach((e) => e.removeAttribute("data-gitupcms-fb-picked"));
        t.setAttribute("data-gitupcms-fb-picked", "");
        setDraft({ el: t, note: "" });
        setPicking(false);
      },
      opts,
    );
    w.addEventListener("resize", drawPins, opts);
    // Images and fonts move things after load.
    const later = setTimeout(drawPins, 800);
    return () => {
      off.abort();
      clearTimeout(later);
      style.remove();
      hovered?.removeAttribute("data-gitupcms-fb-hover");
      d.querySelectorAll("[data-gitupcms-pins]").forEach((e) => e.remove());
      d.querySelectorAll("[data-gitupcms-fb-picked]").forEach((e) => e.removeAttribute("data-gitupcms-fb-picked"));
    };
  }, [refresh]);
  // A new page drops the draft (its element is gone).
  useEffect(() => (setDraft(null), setPicking(false)), [refresh]);

  const cancelDraft = () => {
    doc()?.querySelectorAll("[data-gitupcms-fb-picked]").forEach((e) => e.removeAttribute("data-gitupcms-fb-picked"));
    setDraft(null);
  };
  const saveDraft = () =>
    draft &&
    act("add", async () => {
      const { id } = await post(`${api}/feedback`, { action: "add", path: page, selector: cssPath(draft.el), snippet: snippetOf(draft.el), html: openTag(draft.el), note: draft.note });
      cancelDraft();
      setActive(id);
      setTab("open");
    });
  const copy = (ids?: number[]) =>
    act(`copy:${ids?.join() ?? "all"}`, async () => {
      const { prompt } = await post(`${api}/feedback`, { action: "prompt", ids });
      await navigator.clipboard.writeText(prompt);
      setMessage({ text: t("visual.fb.copied") });
    });
  const show = (p: Pin) => {
    setActive(p.id);
    if (p.path !== page) return go(p.path);
    const d = doc();
    if (d) find(d, p.selector)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const pins = data?.pins ?? [];
  const list = pins.filter((p) => p.status === tab);
  const open = pins.filter((p) => p.status === "open").length;
  return (
    <aside className={`bg-background absolute top-3 right-3 z-10 flex ${picking ? "" : "bottom-3"} w-96 max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-xl border shadow-lg`} aria-label={t("nav.feedback")}>
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <span className="text-sm font-medium">{t("nav.feedback")}</span>
        <button type="button" aria-pressed={picking} className={`${button(picking ? "primary" : "outline", "sm")} ml-auto`} onClick={() => (setPicking(!picking), cancelDraft())}>
          <Crosshair /> {picking ? t("visual.fb.clickElement") : t("visual.fb.select")}
        </button>
        <button type="button" className={button("ghost", "icon")} aria-label={t("visual.fb.close")} title={t("common.close")} onClick={onClose}>
          <X />
        </button>
      </div>
      {/* While picking, only the header stays: the page under the panel must be clickable (phones). */}
      <div className={`${picking ? "hidden" : "flex"} min-h-0 flex-1 flex-col gap-3 overflow-auto p-3`}>
        <div className="flex items-center gap-2">
          <span className={tabList} role="tablist">
            {(["open", "done"] as const).map((s) => (
              <button key={s} type="button" role="tab" aria-selected={tab === s} data-state={tab === s ? "active" : undefined} className={tabTrigger} onClick={() => setTab(s)}>
                {s === "open" ? t("visual.fb.open") : t("common.done")} <span className="text-muted-foreground tabular-nums">{pins.filter((p) => p.status === s).length}</span>
              </button>
            ))}
          </span>
          {data?.canEdit && open > 0 && (
            <button type="button" className={`${button("outline", "sm")} ml-auto`} disabled={!!busy} onClick={() => copy()}>
              {busy === "copy:all" ? <Loader2 className="animate-spin" /> : <Copy />} {t("visual.fb.copyPrompt")}
            </button>
          )}
        </div>
        {message && <p role={message.error ? "alert" : "status"} className={`text-sm ${message.error ? "text-destructive" : "text-muted-foreground"}`}>{message.text}</p>}
        {draft ? (
          <form className="flex flex-col gap-2 rounded-lg border border-violet-500/40 bg-violet-500/5 p-3" onSubmit={(e) => (e.preventDefault(), saveDraft())}>
            <p className="text-muted-foreground truncate text-xs">{t("visual.fb.on", { page }).split("{tag}")[0]}<code>{draft.el.tagName.toLowerCase()}</code>{t("visual.fb.on", { page }).split("{tag}")[1]} {snippetOf(draft.el) && `“${snippetOf(draft.el).slice(0, 60)}”`}</p>
            <textarea autoFocus className={`${inputClass} min-h-20 py-2`} placeholder={t("visual.fb.placeholder")} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} aria-label={t("nav.feedback")} />
            <div className="flex justify-end gap-2">
              <button type="button" className={button("ghost", "sm")} onClick={cancelDraft}><X /> {t("common.cancel")}</button>
              <button type="submit" className={button("primary", "sm")} disabled={!draft.note.trim() || !!busy}>{busy === "add" ? <Loader2 className="animate-spin" /> : <Check />} {t("visual.fb.pin")}</button>
            </div>
          </form>
        ) : (
          !list.length && <p className="text-muted-foreground rounded-lg border p-4 text-sm">{tab === "open" ? t("visual.fb.noneOpen") : t("visual.fb.noneDone")}</p>
        )}
        <ul className="flex flex-col gap-2">
          {list.map((p) => {
            const state = p.path === page ? seen[p.id] : undefined;
            return (
              <li key={p.id} className={`rounded-lg border p-3 text-sm transition-colors ${active === p.id ? "border-violet-500/60 bg-violet-500/5" : ""}`}>
                <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => show(p)}>
                  <span className="rounded bg-violet-600 px-1.5 text-xs font-semibold text-white">F{p.id}</span>
                  <span className="truncate font-medium">{p.author}</span>
                  <span className="text-muted-foreground text-xs">{t(p.role === "owner" ? "members.owner" : (`role.${p.role}` as Key))}</span>
                  <span className={`ml-auto shrink-0 text-xs ${state ? SEEN[state].tone : "text-muted-foreground"}`}>
                    {state ? <>{state === "changed" && <Check className="mr-0.5 inline size-3" />}{t(SEEN[state].label)}</> : <>{p.path} <ExternalLink className="inline size-3" /></>}
                  </span>
                </button>
                <p className="mt-1.5 whitespace-pre-wrap">{p.note}</p>
                <div className="text-muted-foreground mt-2 flex items-center gap-1 text-xs">
                  <span className="mr-auto">{timeAgo(new Date(p.created), document.documentElement.lang || "en")}{p.doneBy && ` · ${t("visual.fb.doneBy", { name: p.doneBy })}`}</span>
                  {data?.canEdit && p.status === "open" && <button type="button" className={button("ghost", "sm")} disabled={!!busy} title={t("visual.fb.promptHint")} onClick={() => copy([p.id])}><Copy /> {t("visual.fb.prompt")}</button>}
                  {data?.canEdit && (
                    <button type="button" className={button("ghost", "sm")} disabled={!!busy} onClick={() => act(`status:${p.id}`, () => post(`${api}/feedback`, { action: "status", id: p.id, status: p.status === "open" ? "done" : "open" }))}>
                      {p.status === "open" ? <><Check /> {t("common.done")}</> : <><Undo2 /> {t("visual.fb.reopen")}</>}
                    </button>
                  )}
                  {(p.mine || data?.canAdmin) && <button type="button" className={button("ghost", "icon")} disabled={!!busy} title={t("visual.delete")} aria-label={t("visual.delete")} onClick={() => act(`delete:${p.id}`, () => post(`${api}/feedback`, { action: "delete", id: p.id }))}><Trash2 /></button>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
