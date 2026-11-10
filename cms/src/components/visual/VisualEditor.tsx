import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUp,
  Blocks,
  Layers,
  ImageUp,
  Code2,
  Eye,
  History,
  ImagePlus,
  SquarePen,
  ExternalLink,
  Loader2,
  MessageSquareDot,
  Monitor,
  MousePointerClick,
  Pencil,
  RotateCw,
  Settings2,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
  WandSparkles,
  X,
  Zap,
} from "lucide-react";
import { button, inputClass, sectionLabel } from "@/components/ui/island";
import { encodeImage } from "@/components/media/encode";
import { timeAgo } from "@/lib/time";
import { instantRender } from "@/lib/instant";
import CodeView from "./CodeView";
import RunView, { type Run } from "./RunView";
import ComponentsPanel, { drawComments, post as postJson, setLook, type Inserted } from "./ComponentsPanel";
import LayersPanel from "./LayersPanel";
import FeedbackPanel from "./FeedbackPanel";
import DeployButton from "./DeployButton";
import type { PickerLibrary } from "@/components/editor/EntryForm";

// Only loaded when an image is replaced: EntryForm brings the Markdown editor along.
const MediaPicker = lazy(() => import("@/components/editor/EntryForm").then((m) => ({ default: m.MediaPicker })));

/** localPreview: with no preview URL the server runs `astro dev` for the repo itself. */
type Props = { api: string; previewUrl: string | null; localPreview: boolean; /** Scripts run in the preview, on its own subdomain (src/lib/previewproxy.ts). */ livePreview?: boolean; routes: string[]; canEdit: boolean; canAdmin: boolean; /** Cloudflare deploy is set up on this server. */ deploy: boolean; ai: boolean; files: string[]; translatable: boolean; libraries: PickerLibrary[] };

type Pick = { el: Element; label: string; html: string; text: string; source?: string; /** Line of the tag in `source`. */ line?: number; /** Where an addition goes: picked by the user, or "" to let the request say (after by default). */ position: "" | "before" | "after" };
type TextEdit = { el: HTMLElement; page: string; from: string; to: string; source?: string; error?: string };
type Proposal = {
  summary: string;
  html: string[];
  /** binary: an attached image, saved at `path` and served at `url`. */
  files: { path: string; sha: string | null; content: string; edits: { search: string; replace: string }[]; binary?: boolean; url?: string }[];
  errors: string[];
};
type Attachment = { name: string; data: string };
/** Blob shas around a commit: undo puts `before` back while the file is still at `after`. */
type UndoFile = { path: string; before: string | null; after: string | null };
type Message =
  | { role: "user"; text: string; picks: string[]; images?: number }
  | { role: "assistant"; text: string; error?: boolean; proposal?: Proposal; state?: "pending" | "applying" | "applied" | "discarded" | "expired" | "undoing" | "undone"; revert?: () => void; run?: Run; undo?: UndoFile[]; review?: { number: number; url: string } };
type Chat = { id: string; title: string; at: number; messages: Message[] };

const MAX_CHATS = 30;
const MAX_ATTACHMENTS = 4;

/** Chats are kept in this browser per site and branch; file contents and live-preview handles are dropped. */
const loadChats = (key: string): Chat[] => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]");
  } catch {
    return [];
  }
};
const storable = (messages: Message[]): Message[] =>
  messages.map((m) =>
    m.role === "user"
      ? m
      : {
          ...m,
          revert: undefined,
          state: m.state === "pending" || m.state === "applying" ? "expired" : m.state === "undoing" ? "applied" : m.state,
          proposal: m.proposal && { ...m.proposal, html: [], files: m.proposal.files.map((f) => ({ ...f, content: "" })) },
        },
  );

/** Photos become WebP (smaller commits); SVG and GIF stay as they are. */
const readImage = async (file: File): Promise<Attachment> => {
  const data = await new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(file);
  });
  if (/svg|gif|webp/.test(file.type)) return { name: file.name, data };
  const blob = await encodeImage(data, "image/webp");
  return { name: file.name.replace(/\.[^.]*$/, ".webp"), data: await new Promise<string>((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.readAsDataURL(blob);
  }) };
};
type Mode = "browse" | "select" | "edit";

const DEVICES = [
  { name: "Mobile", width: 390, icon: Smartphone },
  { name: "Tablet", width: 820, icon: Tablet },
  { name: "Desktop", width: 0, icon: Monitor },
];
const MAX_PICKS = 10;

// Injected into the preview page; the page itself runs no scripts.
/** Replace image, shown on the image under the pointer (inline: the site's CSS doesn't reach it). */
const TOOL =
  "position:fixed;z-index:2147483647;transform:translateX(-100%);display:none;align-items:center;white-space:nowrap;padding:6px 10px;border-radius:8px;border:1px solid rgba(0,0,0,.12);background:#fff;color:#111;font:500 13px/1 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.2);cursor:pointer";
const STYLE = `[data-gitupcms-hover]{outline:2px dashed #8b5cf6!important;outline-offset:2px!important}
[data-gitupcms-picked]{outline:2px solid #8b5cf6!important;outline-offset:2px!important}
[data-gitupcms-edited]{background:color-mix(in oklab,#22c55e 14%,transparent)!important}
[contenteditable]{outline:2px solid #22c55e!important;outline-offset:2px!important;cursor:text}`;


const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const isElement = (n: unknown): n is Element => !!n && (n as Node).nodeType === 1;

/** Closest element holding only text (and <br>), so its text maps 1:1 to a string in the source. */
const textLeaf = (start: Element | null) => {
  for (let e = start; e && e.tagName !== "BODY" && e.tagName !== "HTML"; e = e.parentElement)
    if (norm(e.textContent) && [...e.childNodes].every((n) => n.nodeType === 3 || n.nodeName === "BR")) return e as HTMLElement;
  return null;
};

/** Text node at a point, wrapped in a span so text beside links or <strong> can be edited on its own. */
const textAt = (d: Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }, x: number, y: number) => {
  const node = d.caretRangeFromPoint?.(x, y)?.startContainer;
  return node?.nodeType === 3 && norm(node.textContent).length > 1 ? wrapText(node as Text) : null;
};
const wrapText = (node: Text) => {
  const span = node.ownerDocument.createElement("span");
  span.setAttribute("data-gitupcms-text", "");
  node.replaceWith(span);
  span.append(node);
  return span;
};

/** The one image an element is or holds, for Replace image. */
const imageIn = (el: Element) => (el.tagName === "IMG" ? el : el.querySelectorAll("img").length === 1 ? el.querySelector("img") : null) as HTMLImageElement | null;

/**
 * The visible image under a point, by its box: decorative images often have pointer-events: none (and sit under
 * overlays), so hit testing misses them. The smallest box wins when images overlap.
 */
const imageAt = (d: Document, x: number, y: number) =>
  [...d.images]
    .map((img) => ({ img, r: img.getBoundingClientRect() }))
    .filter(({ img, r }) => r.width >= 48 && r.height >= 48 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && getComputedStyle(img).visibility !== "hidden")
    .sort((a, b) => a.r.width * a.r.height - b.r.width * b.r.height)[0]?.img ?? null;

const sourceOf = (el: Element) => el.closest("[data-astro-source-file]")?.getAttribute("data-astro-source-file") ?? undefined;

const describe = (el: Element): Pick => {
  const clone = el.cloneNode(true) as Element;
  [clone, ...clone.querySelectorAll("*")].forEach((n) => [...n.attributes].filter((a) => a.name.startsWith("data-gitupcms") || a.name === "contenteditable").forEach((a) => n.removeAttribute(a.name)));
  const text = norm(el.textContent);
  const alt = el.getAttribute("alt") || el.getAttribute("aria-label") || "";
  const line = Number(el.closest("[data-astro-source-loc]")?.getAttribute("data-astro-source-loc")?.split(":")[0]) || undefined;
  return { el, html: clone.outerHTML.slice(0, 3000), text: text.slice(0, 300), source: sourceOf(el), line, label: `${el.tagName.toLowerCase()} · ${(text || alt || "(no text)").slice(0, 60)}`, position: "" };
};

const post = async (url: string, body: unknown, method = "POST") => {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({ error: "Unexpected response." }));
  if (!res.ok) throw new Error(json.error);
  return json.data;
};

/** A copy of a live page (src/lib/previewproxy.ts) to edit: scripts out (the frame's sandbox blocks them too), assets from the preview. */
const snapshotDoc = (html: string, url: string, path: string) => {
  const d = new DOMParser().parseFromString(html, "text/html");
  d.querySelectorAll("script, base, meta[http-equiv]").forEach((e) => e.remove());
  const meta = (attrs: Record<string, string>, tag = "meta") => Object.assign(d.createElement(tag), attrs);
  d.head.prepend(
    Object.assign(meta({}), { httpEquiv: "Content-Security-Policy", content: "script-src 'none'; object-src 'none'; form-action 'none'" }),
    meta({ href: url }, "base"),
    meta({ name: "gitupcms-path", content: path }),
  );
  return `<!doctype html>${d.documentElement.outerHTML}`;
};

export default function VisualEditor({ api, previewUrl: initialPreview, localPreview, livePreview, routes, canEdit, canAdmin, deploy, ai, files, translatable, libraries }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [preview, setPreview] = useState(initialPreview);
  // ?path=/about/ opens that page (links from the Pages screen).
  const [start] = useState(() => new URLSearchParams(location.search).get("path")?.replace(/^(?!\/)/, "/") ?? "/");
  const [src, setSrc] = useState({ path: start, key: 0 });
  const [path, setPath] = useState(start);
  // The header's "View site" opens the page shown in the preview.
  useEffect(() => {
    const a = document.querySelector<HTMLAnchorElement>("a[data-view-site]");
    if (a) a.href = `${a.dataset.viewSite}?path=${encodeURIComponent(path)}`;
  }, [path]);
  const [address, setAddress] = useState(start);
  const [device, setDevice] = useState(DEVICES.length - 1);
  // Opens on Preview (links work); Selecting and Edit content are turned on by hand.
  const [mode, setMode] = useState<Mode>("browse");
  const [picks, setPicks] = useState<Pick[]>([]);
  const [edits, setEdits] = useState<TextEdit[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachError, setAttachError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  // Replace image: the image and its URL while the media library is open, then which files to change when several name it.
  const [replace, setReplace] = useState<{ img: HTMLImageElement; url: string } | null>(null);
  const [choice, setChoice] = useState<{ payload: Record<string, unknown>; name: string; choices: { file: string; count: number }[]; picked: string[] } | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const historyKey = `gitupcms-ai-chats:${api}`;
  const [chats, setChats] = useState<Chat[]>(() => loadChats(historyKey));
  const [chatId, setChatId] = useState<string>(() => crypto.randomUUID());
  const [showHistory, setShowHistory] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [view, setView] = useState<"preview" | "code">("preview");
  const [codePath, setCodePath] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  // A new page opens with it (Pages → New page).
  const [components, setComponents] = useState(() => canEdit && new URLSearchParams(location.search).has("components"));
  const [layers, setLayers] = useState(false);
  // Everyone (viewers too) can pin feedback; ?feedback opens it (the sidebar's Feedback link). One side panel at a time.
  const [feedback, setFeedback] = useState(() => new URLSearchParams(location.search).has("feedback"));
  const panel = (which: "components" | "layers" | "feedback" | null) => (setComponents(which === "components"), setLayers(which === "layers"), setFeedback(which === "feedback"));
  // The comments widget's look (set in Layers), for the preview; sites without comments (or non-admins) keep the default.
  useEffect(() => void postJson(`${api}/comments`, { action: "settings" }).then((d) => setLook({ theme: d.theme, primaryColor: d.primaryColor, radius: d.radius }), () => {}), [api]);
  const [loads, setLoads] = useState(0);
  // Off by default: translating overwrites hand-edited translations and costs one AI call per language.
  const [translate, setTranslateState] = useState(() => translatable && localStorage.getItem("gitupcms-translate") === "1");
  const setTranslate = (on: boolean) => (setTranslateState(on), localStorage.setItem("gitupcms-translate", on ? "1" : "0"));
  const translateToggle = translatable && (
    <label className="text-muted-foreground flex items-center gap-1.5 text-xs" title="Also apply the change, translated, to the same file in the other languages (one AI call per language)">
      <input type="checkbox" className="size-4 accent-current" checked={translate} onChange={(e) => setTranslate(e.target.checked)} />
      Translate to other languages
    </label>
  );
  const [settings, setSettings] = useState(!initialPreview && !localPreview && canAdmin && localStorage.getItem("gitupcms-instant") === "0");
  const [loading, setLoading] = useState(true);
  // Instant preview: the page is rendered in this browser (src/lib/instant.ts), with unsaved AI changes on top.
  // Renders in the browser, no preview server. On unless turned off, or the live preview (scripts running) is available.
  const [instant, setInstantState] = useState(() => (localStorage.getItem("gitupcms-instant") ?? (livePreview && (initialPreview || localPreview) ? "0" : "1")) !== "0");
  const [instantDoc, setInstantDoc] = useState<string | null>(null);
  const [instantError, setInstantError] = useState("");
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const keepScroll = useRef<number | null>(null);

  // Live preview: the page runs in `liveFrame` with its scripts (menus, carousels), on another origin. Selecting,
  // editing and the panels need its DOM, so they work on a copy of the page as it is now, shown in `frame`.
  const live = Boolean(livePreview) && !instant;
  const needDom = mode !== "browse" || layers || components || feedback;
  const needs = useRef(needDom);
  needs.current = needDom;
  const liveFrame = useRef<HTMLIFrameElement>(null);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const asked = useRef(0);
  const askSnapshot = () => liveFrame.current?.contentWindow?.postMessage({ gitupcms: "snapshot", id: ++asked.current }, "*");
  useEffect(() => {
    if (!live) return;
    const onMessage = (e: MessageEvent) => {
      const m = e.data;
      if (e.source !== liveFrame.current?.contentWindow || m?.gitupcms !== true) return;
      if (m.type === "page" && typeof m.path === "string") {
        setPath(m.path), setAddress(m.path), setLoading(false);
        if (needs.current) askSnapshot(); // a reload or hot update while editing: a fresh copy
      } else if (m.type === "snapshot" && m.id === asked.current && typeof m.html === "string") {
        keepScroll.current = Number(m.scrollY) || 0;
        setSnapshot(snapshotDoc(m.html, String(m.url), String(m.path)));
      }
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, [live]);
  useEffect(() => {
    if (!live) return;
    if (needDom) askSnapshot();
    else setSnapshot(null);
  }, [live, needDom]);
  const onLiveLoad = () => {
    // Same-origin only while the CMS answers (starting the dev server); the site's own pages read as null.
    if (liveFrame.current?.contentDocument?.querySelector('meta[name="gitupcms-wait"]')) return void setTimeout(() => setSrc((s) => ({ ...s, key: s.key + 1 })), 2000);
    setLoading(false);
  };
  const setInstant = (on: boolean) => {
    localStorage.setItem("gitupcms-instant", on ? "1" : "0");
    setInstantError("");
    setInstantDoc(null);
    setLoading(true);
    setInstantState(on);
  };

  // Listeners in the frame read the latest state through refs.
  const state = useRef({ mode, picks, edits, path });
  state.current = { mode, picks, edits, path };
  const log = useRef<HTMLDivElement>(null);
  // Block bodies: scrollTo returns a promise in newer browsers, and React treats a returned value as cleanup.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy, run]);

  useEffect(() => {
    if (!messages.length) return;
    setChats((all) => {
      const title = (messages.find((m) => m.role === "user")?.text ?? "Chat").slice(0, 80);
      const next = [{ id: chatId, title, at: Date.now(), messages: storable(messages) }, ...all.filter((c) => c.id !== chatId)].slice(0, MAX_CHATS);
      try {
        localStorage.setItem(historyKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [messages]);

  const doc = () => frame.current?.contentDocument ?? null;
  const go = (to: string) => {
    const p = to.startsWith("/") ? to : `/${to}`;
    setAddress(p);
    setLoading(true);
    setSrc((s) => ({ path: p, key: s.key + 1 }));
  };
  const say = (m: Message) => setMessages((all) => [...all, m]);

  // A new page or a reload re-reads the repo; new AI changes only re-render, keeping the scroll position.
  const rendered = useRef<unknown>(null);
  useEffect(() => {
    if (!instant) return void (rendered.current = null);
    const fresh = rendered.current !== src;
    rendered.current = src;
    if (!fresh) keepScroll.current = frame.current?.contentWindow?.scrollY ?? null;
    let stale = false;
    setInstantError("");
    instantRender(api, src.path, overrides, fresh)
      .then((r) => !stale && setInstantDoc(r.html))
      .catch((e: Error) => !stale && (setInstantError(e.message), setLoading(false)));
    return () => void (stale = true);
  }, [instant, src, overrides]);

  // Hover outlines belong to the current mode only.
  useEffect(() => {
    doc()?.querySelectorAll("[data-gitupcms-hover]").forEach((e) => e.removeAttribute("data-gitupcms-hover"));
  }, [mode]);

  const togglePick = (el: Element) => {
    const current = state.current.picks;
    if (current.some((p) => p.el === el)) {
      el.removeAttribute("data-gitupcms-picked");
      setPicks(current.filter((p) => p.el !== el));
    } else if (current.length < MAX_PICKS) {
      el.setAttribute("data-gitupcms-picked", "");
      setPicks([...current, describe(el)]);
    }
  };
  const clearPicks = () => {
    state.current.picks.forEach((p) => p.el.removeAttribute("data-gitupcms-picked"));
    setPicks([]);
  };

  const upsertEdit = (edit: TextEdit) =>
    setEdits((all) => {
      const rest = all.filter((e) => e.el !== edit.el);
      return edit.from === edit.to && !edit.error ? rest : [...rest, edit];
    });

  const startEdit = (el: HTMLElement | null, x: number, y: number) => {
    if (!el || el.isContentEditable) return;
    const before = el.textContent ?? "";
    const known = state.current.edits.find((e) => e.el === el);
    const from = known?.from ?? norm(before);
    let cancelled = false;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") (cancelled = true), el.blur();
      if (ev.key === "Enter" && !ev.shiftKey) ev.preventDefault(), el.blur();
    };
    el.addEventListener("keydown", onKey);
    el.addEventListener(
      "blur",
      () => {
        el.removeEventListener("keydown", onKey);
        el.removeAttribute("contenteditable");
        if (cancelled) el.textContent = before;
        const to = norm(el.textContent);
        if (to === from) el.removeAttribute("data-gitupcms-edited");
        else el.setAttribute("data-gitupcms-edited", "");
        upsertEdit({ el, page: state.current.path, from, to, source: sourceOf(el) });
      },
      { once: true },
    );
    el.setAttribute("contenteditable", "plaintext-only");
    el.focus();
    // Put the caret where the user clicked.
    const d = el.ownerDocument as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null };
    const range = d.caretRangeFromPoint?.(x, y);
    if (range) d.getSelection()?.removeAllRanges(), d.getSelection()?.addRange(range);
  };

  const onLoad = () => {
    const d = doc();
    setLoading(false);
    if (!d?.head) return;
    if (d.querySelector('meta[name="gitupcms-wait"]')) {
      setTimeout(() => setSrc((s) => ({ ...s, key: s.key + 1 })), 2000);
      return;
    }
    const current = d.querySelector('meta[name="gitupcms-path"]')?.getAttribute("content");
    if (current) setPath(current), setAddress(current);
    if (keepScroll.current != null) d.defaultView?.scrollTo({ top: keepScroll.current, behavior: "instant" }), (keepScroll.current = null);
    // A live page's copy: its scrolled carousels and boxes.
    d.querySelectorAll<HTMLElement>("[data-gitupcms-scroll]").forEach((el) => {
      const [left, top] = el.dataset.gitupcmsScroll!.split(",").map(Number);
      el.scrollTo({ left, top, behavior: "instant" });
      el.removeAttribute("data-gitupcms-scroll");
    });
    setLoads((n) => n + 1);
    const style = d.createElement("style");
    style.textContent = STYLE;
    d.head.append(style);
    drawComments(d);
    setPicks([]);

    // Unsaved text edits of this page come back after a reload or navigation.
    const page = current ?? state.current.path;
    const leaves = [...d.body.querySelectorAll("*")].filter((e) => textLeaf(e) === e) as HTMLElement[];
    setEdits((all) =>
      all.map((e) => {
        if (e.page !== page) return e;
        let el: HTMLElement | undefined = leaves.find((l) => norm(l.textContent) === e.from);
        if (!el) {
          const walk = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n && !el; n = walk.nextNode()) if (norm(n.textContent) === e.from) el = wrapText(n as Text);
        }
        if (!el) return e;
        el.textContent = e.to;
        el.setAttribute("data-gitupcms-edited", "");
        return { ...e, el };
      }),
    );

    const tool = d.createElement("button");
    tool.type = "button";
    tool.textContent = "Replace image";
    tool.setAttribute("style", TOOL);
    d.body.append(tool);
    let under: HTMLImageElement | null = null;
    const hideTool = () => ((tool.style.display = "none"), (under = null));
    // The image under the pointer, also below an overlay (a hero's tint) that takes the hover.
    d.addEventListener("mousemove", (ev) => {
      if (ev.target === tool) return;
      const img = canEdit && state.current.mode !== "browse" ? imageAt(d, ev.clientX, ev.clientY) : undefined;
      if (!img || img.hasAttribute("data-gitupcms-replacing")) return void hideTool();
      if (img === under) return;
      under = img;
      const r = img.getBoundingClientRect();
      Object.assign(tool.style, { display: "inline-flex", top: `${Math.max(r.top, 0) + 8}px`, left: `${Math.min(r.right, d.documentElement.clientWidth) - 8}px` });
    });
    d.addEventListener("scroll", hideTool, true);
    d.documentElement.addEventListener("mouseleave", hideTool);

    let hovered: Element | null = null;
    d.addEventListener("mouseover", (ev) => {
      hovered?.removeAttribute("data-gitupcms-hover");
      hovered = null;
      const m = state.current.mode;
      if (m === "browse" || !isElement(ev.target) || ev.target === tool) return;
      hovered = m === "edit" ? (textLeaf(ev.target) ?? (ev.target.tagName === "IMG" ? ev.target : null)) : ev.target;
      hovered?.setAttribute("data-gitupcms-hover", "");
    });
    d.addEventListener("submit", (ev) => ev.preventDefault(), true);
    d.addEventListener(
      "click",
      (ev) => {
        if (!isElement(ev.target)) return;
        if (ev.target === tool) {
          ev.preventDefault();
          ev.stopPropagation();
          if (under) chooseImage(under);
          return;
        }
        const m = state.current.mode;
        const link = ev.target.closest("a[href]") as HTMLAnchorElement | null;
        if (m === "browse") {
          if (!link) return;
          ev.preventDefault();
          const url = new URL(link.href);
          if (url.origin === new URL(d.baseURI).origin) go(url.pathname + url.search);
          else window.open(url.href, "_blank", "noopener");
          return;
        }
        if ((ev.target as HTMLElement).isContentEditable) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (m === "select") togglePick(ev.target);
        else {
          // Edit content: a click on an image (or one under an overlay, with no text there) replaces it.
          const leaf = ev.target.tagName === "IMG" ? null : (textLeaf(ev.target) ?? textAt(d, ev.clientX, ev.clientY));
          const img = leaf ? null : (ev.target.tagName === "IMG" ? (ev.target as HTMLImageElement) : imageAt(d, ev.clientX, ev.clientY));
          if (img) chooseImage(img);
          else startEdit(leaf, ev.clientX, ev.clientY);
        }
      },
      true,
    );
  };

  const reload = () => {
    setLoading(true);
    setSrc((s) => ({ ...s, key: s.key + 1 }));
  };
  // A swapped image shows the new file's /raw URL, which maps to no file in the code: it waits for the reload.
  const chooseImage = (img: HTMLImageElement) =>
    img.hasAttribute("data-gitupcms-replacing") ? say({ role: "assistant", text: "This image is still being replaced: try again once the preview reloads.", error: true }) : setReplace({ img, url: img.currentSrc || img.src });
  /** Shows the new image at once and commits it (or asks which files to change first); a reload shows the result. */
  const sendImage = async (payload: Record<string, unknown>, img?: HTMLImageElement, shown?: string) => {
    setImageBusy(true);
    if (img && shown) {
      img.removeAttribute("srcset");
      img.closest("picture")?.querySelectorAll("source").forEach((s) => s.remove());
      img.src = shown;
      img.setAttribute("data-gitupcms-replacing", "");
    }
    try {
      const res = await post(`${api}/visual/edit`, { action: "image", page: state.current.path, ...payload });
      if (res.choices) return setChoice({ payload, name: res.name, choices: res.choices, picked: [res.choices[0].file] });
      setChoice(null);
      say({ role: "assistant", text: `Replaced the image with ${res.image} in ${res.files.join(", ")}.`, state: "applied", undo: res.undo?.length ? res.undo : undefined, review: res.review });
      reload();
    } catch (err: any) {
      setChoice(null);
      say({ role: "assistant", text: err.message, error: true });
      reload();
    } finally {
      setImageBusy(false);
    }
  };
  const pickImage = async (from: { file: string } | { upload: File }) => {
    const target = replace!;
    setReplace(null);
    try {
      if ("file" in from) await sendImage({ url: target.url, from: from.file }, target.img, new URL(`${api}/raw?path=${encodeURIComponent(from.file)}`, location.href).href); // absolute: the frame's <base> is the preview site
      else {
        const image = await readImage(from.upload);
        await sendImage({ url: target.url, image }, target.img, image.data);
      }
    } catch (err: any) {
      say({ role: "assistant", text: err.message, error: true });
    }
  };
  const inserted = (r: Inserted) => {
    say({ role: "assistant", text: `Added ${r.name} to ${r.file}.`, state: "applied", undo: r.undo, review: r.review });
    reload();
  };
  const moved = (r: Inserted) => {
    say({ role: "assistant", text: `${r.name} in ${r.file}.`, state: "applied", undo: r.undo, review: r.review });
    reload();
  };
  const discardEdits = () => {
    setEdits([]);
    reload();
  };

  const publish = async () => {
    const pending = state.current.edits;
    if (!pending.length) return;
    setPublishing(true);
    const failed: TextEdit[] = [];
    const saved: string[] = [];
    const undo: UndoFile[] = [];
    const translateErrors: string[] = [];
    const reviews: { number: number; url: string }[] = [];
    for (const page of [...new Set(pending.map((e) => e.page))]) {
      const batch = pending.filter((e) => e.page === page);
      try {
        const res = await post(`${api}/visual/edit`, { action: "text", page, translate, changes: batch.map(({ from, to, source }) => ({ from, to, source })) });
        translateErrors.push(...(res.translateErrors ?? []));
        saved.push(...res.saved);
        undo.push(...(res.undo ?? []));
        if (res.review) reviews.push(res.review);
        for (const f of res.failed) {
          const e = batch.find((b) => b.from === f.from);
          if (e) failed.push({ ...e, error: f.reason });
        }
      } catch (err: any) {
        failed.push(...batch.map((e) => ({ ...e, error: err.message })));
      }
    }
    setEdits(failed);
    say({
      role: "assistant",
      error: failed.length > 0 || translateErrors.length > 0,
      state: undo.length || reviews.length ? "applied" : undefined,
      undo: undo.length ? undo : undefined,
      review: reviews[0],
      text: [
        saved.length ? `${reviews.length ? "Sent for review" : "Committed"} ${pending.length - failed.length} text edit(s) to ${[...new Set(saved)].join(", ")}.` : "",
        failed.length ? `${failed.length} edit(s) could not be saved; they are still listed with the reason.` : "",
        translateErrors.length ? `Not translated: ${translateErrors.join("; ")}.` : "",
      ].filter(Boolean).join(" "),
    });
    setPublishing(false);
  };

  /** Shows the AI's HTML in place of the picked elements; returns how to undo it. */
  const previewHtml = (picked: Pick[], html: string[], images: { url: string; data: string }[] = []) => {
    const undo: (() => void)[] = [];
    picked.forEach((p, i) => {
      const h = html[i];
      if (h === undefined || !p.el.isConnected) return;
      p.el.removeAttribute("data-gitupcms-picked");
      if (h === "") {
        const el = p.el as HTMLElement;
        const display = el.style.display;
        el.style.display = "none";
        undo.push(() => (el.style.display = display));
        return;
      }
      const tpl = p.el.ownerDocument.createElement("template");
      tpl.innerHTML = h;
      // Several elements when the request adds something before or after the selection.
      const nodes = [...tpl.content.children];
      if (!nodes.length) return;
      // Attached images are not on the site yet: show them from memory.
      for (const img of nodes.flatMap((n) => [n, ...n.querySelectorAll("img, source")]))
        for (const attr of ["src", "srcset"]) {
          const hit = images.find((i) => img.getAttribute(attr)?.includes(i.url));
          if (hit) img.setAttribute(attr, hit.data);
        }
      p.el.replaceWith(...nodes);
      undo.push(() => (nodes[0].replaceWith(p.el), nodes.slice(1).forEach((n) => n.remove())));
    });
    return () => undo.reverse().forEach((u) => u());
  };

  const send = async (instruction = prompt) => {
    const text = instruction.trim();
    if (!text || busy) return;
    const picked = state.current.picks;
    const images = attachments;
    say({ role: "user", text, picks: picked.map((p) => p.label), images: images.length || undefined });
    setPrompt("");
    setAttachments([]);
    setBusy(true);
    let live: Run = { steps: [], current: 0, actions: [], thoughts: "", started: Date.now() };
    const update = (patch: Partial<Run>) => setRun((live = { ...live, ...patch }));
    update({});
    try {
      const response = await fetch(`${api}/visual/edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ai",
          instruction: text,
          page: state.current.path,
          elements: picked.map(({ html, text, source, line, position }) => ({ html, text, source, line, position })),
          attachments: images,
          translate,
        }),
      });
      if (!response.ok || !response.body) throw new Error((await response.json().catch(() => ({}))).error ?? "Unexpected response.");
      // NDJSON: progress events, then the result (or an error).
      let res: Proposal | null = null;
      let rest = "";
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        const lines = (rest + chunk.value).split("\n");
        rest = lines.pop()!;
        for (const line of lines.filter((l) => l.trim())) {
          const e = JSON.parse(line);
          if (e.type === "plan") update({ steps: e.steps });
          else if (e.type === "step") update({ current: e.index });
          else if (e.type === "action") update({ actions: [...live.actions, e.label] });
          else if (e.type === "thought") update({ thoughts: live.thoughts + e.text });
          else if (e.type === "error") throw new Error(e.error);
          else if (e.type === "result") res = e.data;
        }
      }
      if (!res) throw new Error("The answer was cut off. Try again.");
      const mime = (path: string) => ({ svg: "image/svg+xml", jpg: "image/jpeg" })[path.split(".").pop()!] ?? `image/${path.split(".").pop()}`;
      const shown = res.files.filter((f) => f.binary).map((f) => ({ url: f.url!, data: `data:${mime(f.path)};base64,${f.content}` }));
      // Instant: the page re-renders with the proposed files; otherwise the server's HTML replaces the picked elements.
      const changed = Object.fromEntries(res.files.filter((f) => !f.binary).map((f) => [f.path, f.content]));
      const revert = !res.files.length
        ? undefined
        : instant && Object.keys(changed).length
          ? (setOverrides((o) => ({ ...o, ...changed })),
            () => setOverrides((o) => Object.fromEntries(Object.entries(o).filter(([p, c]) => changed[p] !== c))))
          : previewHtml(picked, res.html, shown);
      clearPicks();
      say({
        role: "assistant",
        text: res.summary || (res.files.length ? "Here is the change." : "I could not make that change."),
        error: !res.files.length,
        proposal: res,
        state: res.files.length ? "pending" : undefined,
        revert,
        run: { ...live, ended: Date.now() },
      });
    } catch (err: any) {
      say({ role: "assistant", text: err.message, error: true, run: live.steps.length ? { ...live, ended: Date.now(), failed: true } : undefined });
    }
    setRun(null);
    setBusy(false);
  };

  const setProposal = (i: number, patch: Partial<Extract<Message, { role: "assistant" }>>) =>
    setMessages((all) => all.map((m, j) => (j === i && m.role === "assistant" ? { ...m, ...patch } : m)));

  const apply = async (i: number) => {
    const m = messages[i];
    if (m.role !== "assistant" || !m.proposal) return;
    setProposal(i, { state: "applying" });
    const question = [...messages.slice(0, i)].reverse().find((x) => x.role === "user")?.text ?? "";
    try {
      const res = await post(`${api}/visual/edit`, {
        action: "apply",
        files: m.proposal.files.map(({ path, sha, content, binary }) => ({ path, sha, content, binary })),
        message: m.proposal.summary || question,
      });
      setProposal(i, { state: "applied", undo: res.undo?.length ? res.undo : undefined, review: res.review });
    } catch (err: any) {
      setProposal(i, { state: "pending" });
      say({ role: "assistant", text: err.message, error: true });
    }
  };

  const undo = async (i: number) => {
    const m = messages[i];
    if (m.role !== "assistant" || !m.undo) return;
    setProposal(i, { state: "undoing" });
    try {
      await post(`${api}/visual/edit`, { action: "undo", files: m.undo, message: m.proposal?.summary || m.text });
      if (instant) m.revert?.();
      setProposal(i, { state: "undone", revert: undefined });
      reload();
    } catch (err: any) {
      setProposal(i, { state: "applied" });
      say({ role: "assistant", text: err.message, error: true });
    }
  };

  const discard = (i: number) => {
    const m = messages[i];
    if (m.role === "assistant") m.revert?.();
    setProposal(i, { state: "discarded" });
  };

  const attach = async (files: FileList | null) => {
    setAttachError("");
    const room = MAX_ATTACHMENTS - attachments.length;
    try {
      const added = await Promise.all([...(files ?? [])].filter((f) => f.type.startsWith("image/")).slice(0, room).map(readImage));
      if (added.some((a) => a.data.length > 5 * 1024 * 1024 * 1.37)) throw new Error("Images must be under 5 MB.");
      setAttachments((all) => [...all, ...added]);
    } catch (e: any) {
      setAttachError(e.message);
    }
  };

  const newChat = () => {
    messages.forEach((m) => m.role === "assistant" && m.state === "pending" && m.revert?.());
    setMessages([]);
    setChatId(crypto.randomUUID());
    setShowHistory(false);
  };
  const openChat = (c: Chat) => {
    if (c.id !== chatId) {
      messages.forEach((m) => m.role === "assistant" && m.state === "pending" && m.revert?.());
      setMessages(c.messages);
      setChatId(c.id);
    }
    setShowHistory(false);
  };
  const deleteChat = (id: string) => {
    const next = chats.filter((c) => c.id !== id);
    setChats(next);
    localStorage.setItem(historyKey, JSON.stringify(next));
    if (id === chatId) newChat();
  };

  const width = DEVICES[device].width;

  return (
    <div className="-m-4 flex h-[calc(100dvh-3.5rem)] flex-col md:-m-6 lg:flex-row">
      {/* Chat */}
      <section className="flex min-h-0 min-w-0 flex-col border-b lg:w-[360px] lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center gap-1 border-b px-2 py-2">
          <a href={api.replace(/^\/api/, "")} aria-label="Back to the site" title="Back" className={button("ghost", "icon")}>
            <ArrowLeft />
          </a>
          <WandSparkles className="ml-1 size-4 shrink-0" />
          <h1 className="ml-1 truncate text-sm font-semibold">AI Editor</h1>
          <span className="ml-auto flex shrink-0 items-center">
            {preview && (
              <a href={preview + path} target="_blank" rel="noreferrer" aria-label="Open preview" title="Open preview" className={button("ghost", "icon")}>
                <ExternalLink />
              </a>
            )}
            {canEdit && ai && (
              <>
                <button type="button" aria-label="New chat" title="New chat" disabled={busy} onClick={newChat} className={button("ghost", "icon")}>
                  <SquarePen />
                </button>
                <button type="button" aria-pressed={showHistory} onClick={() => setShowHistory(!showHistory)} className={button(showHistory ? "outline" : "ghost", "sm")}>
                  <History /> History
                </button>
              </>
            )}
          </span>
        </div>

        {showHistory && (
          <div className="flex min-h-40 flex-1 flex-col overflow-y-auto p-2">
            {!chats.length && <p className="text-muted-foreground p-2 text-sm">No chats yet.</p>}
            {chats.map((c) => (
              <div key={c.id} className={`group flex items-center gap-1 rounded-lg ${c.id === chatId ? "bg-muted" : "hover:bg-muted/60"}`}>
                <button type="button" onClick={() => openChat(c)} className="grid min-w-0 flex-1 gap-0.5 px-2 py-2 text-left">
                  <span className="truncate text-sm">{c.title}</span>
                  <span className="text-muted-foreground text-xs">
                    {timeAgo(new Date(c.at))} · {c.messages.filter((m) => m.role === "assistant" && m.state === "applied").length} applied
                  </span>
                </button>
                <button type="button" aria-label={`Delete chat ${c.title}`} onClick={() => deleteChat(c.id)} className="text-muted-foreground hover:text-destructive p-2 opacity-0 group-hover:opacity-100 focus:opacity-100">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div ref={log} className={`${showHistory ? "hidden" : "flex"} min-h-40 flex-1 flex-col gap-3 overflow-y-auto p-4`}>
          {!messages.length && (
            <div className="text-muted-foreground grid min-w-0 grid-cols-1 gap-2 text-sm">
              <p>{canEdit ? "Pick elements on the page and describe a change, or switch to Edit content to change text in place (click an image there to replace it)." : "You can browse the site preview and ask for changes: open Feedback, select an element and say what should change."}</p>
              {canEdit && !ai && <p className="text-xs">AI is off. Set AI_API_KEY on the server (9router DeepSeek Flash by default) to ask for changes.</p>}
            </div>
          )}
          {messages.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="bg-muted ml-8 grid min-w-0 grid-cols-1 gap-1.5 rounded-xl px-3 py-2 text-sm">
                <p className="whitespace-pre-wrap wrap-anywhere">{m.text}</p>
                {!!m.images && (
                  <span className="text-muted-foreground text-xs">
                    <ImagePlus className="mr-1 inline size-3" />
                    {m.images} image(s)
                  </span>
                )}
                {m.picks.map((p) => (
                  <span key={p} className="text-muted-foreground truncate text-xs">
                    <MousePointerClick className="mr-1 inline size-3" />
                    {p}
                  </span>
                ))}
              </div>
            ) : (
              <div key={i} className={`grid min-w-0 grid-cols-1 gap-2 rounded-xl border px-3 py-2 text-sm ${m.error ? "border-destructive/40" : ""}`}>
                {m.run && <RunView run={m.run} />}
                <p className={`wrap-anywhere ${m.error ? "text-destructive" : ""}`}>{m.text}</p>
                {m.proposal?.files.map((f) => (
                  <details key={f.path} open={Boolean(f.sha) && !f.binary} className="rounded-lg border text-xs">
                    <summary className="cursor-pointer px-2 py-1.5 font-mono break-all">
                      {f.path} <span className="text-muted-foreground">· {f.binary ? "new image" : f.sha ? `${f.edits.length} edit(s)` : "new file"}</span>
                    </summary>
                    <div className="grid min-w-0 grid-cols-1 gap-1 border-t p-2">
                      {f.edits.map((e, j) => (
                        <div key={j} className="grid min-w-0 grid-cols-1 gap-0.5 font-mono text-[11px] leading-snug">
                          {e.search && <pre className="overflow-x-auto rounded bg-red-500/10 p-1.5 whitespace-pre-wrap text-red-600 line-through dark:text-red-400">{e.search}</pre>}
                          <pre className="overflow-x-auto rounded bg-green-500/10 p-1.5 whitespace-pre-wrap text-green-700 dark:text-green-400">{e.replace || "(removed)"}</pre>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
                {!!m.proposal?.errors.length && <p className="wrap-anywhere text-xs text-amber-600 dark:text-amber-400">Skipped: {m.proposal.errors.join("; ")}</p>}
                {m.state === "pending" || m.state === "applying" ? (
                  <div className="flex gap-2">
                    <button type="button" className={button("primary", "sm")} disabled={m.state === "applying"} onClick={() => apply(i)}>
                      {m.state === "applying" ? <Loader2 className="animate-spin" /> : null} Apply & commit
                    </button>
                    <button type="button" className={button("outline", "sm")} disabled={m.state === "applying"} onClick={() => discard(i)}>
                      Discard
                    </button>
                  </div>
                ) : m.state ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground flex-1 text-xs">
                      {m.review && m.state === "applied" ? (
                        <>
                          Sent for review:{" "}
                          <a href={m.review.url} target="_blank" rel="noreferrer" className="underline">#{m.review.number}</a>. Publish it from Reviews.
                        </>
                      ) : ({ applied: "Committed. The live site updates after its next deploy.", undoing: "Undoing…", undone: "Undone: the files are back as they were.", expired: "Not applied.", discarded: "Discarded." })[m.state]}
                    </span>
                    {m.undo && (m.state === "applied" || m.state === "undoing") && canEdit && (
                      <button type="button" className={button("outline", "sm")} disabled={m.state === "undoing"} onClick={() => undo(i)}>
                        {m.state === "undoing" ? <Loader2 className="animate-spin" /> : <Undo2 />} Undo
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
            ),
          )}
          {busy && run && (
            <div className="grid min-w-0 grid-cols-1 rounded-xl border px-3 py-2">
              <RunView run={run} />
            </div>
          )}
        </div>

        {edits.length > 0 && (
          <div className="grid min-w-0 grid-cols-1 gap-1.5 border-t px-4 py-3">
            <div className="flex items-center justify-between">
              <span className={sectionLabel}>Text edits ({edits.length})</span>
              <button type="button" className="text-muted-foreground hover:text-foreground text-xs" onClick={discardEdits}>Discard all</button>
            </div>
            <ul className="grid min-w-0 grid-cols-1 max-h-36 gap-1 overflow-y-auto text-xs">
              {edits.map((e, i) => (
                <li key={i} className="grid min-w-0 grid-cols-1 gap-0.5 rounded-md border px-2 py-1">
                  <span className="text-muted-foreground truncate line-through">{e.from}</span>
                  <span className="truncate">{e.to || <em className="text-muted-foreground">(deleted)</em>}</span>
                  {e.error && <span className="text-destructive">{e.error}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {canEdit && ai && (
          <div className="grid min-w-0 grid-cols-1 gap-2 border-t p-3">
            {picks.length > 0 && (
              <div className="grid min-w-0 grid-cols-1 gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Selected elements ({picks.length}/{MAX_PICKS})</span>
                  <span className="flex gap-3">
                    {picks.length === 1 && imageIn(picks[0].el) && (
                      <button type="button" className="inline-flex items-center gap-1 hover:underline" onClick={() => chooseImage(imageIn(picks[0].el)!)}>
                        <ImageUp className="size-3.5" /> Replace image
                      </button>
                    )}
                    <button type="button" className="text-destructive hover:underline" onClick={() => send("Remove the selected element(s) from the page.")}>
                      Delete
                    </button>
                    <button type="button" className="text-muted-foreground hover:text-foreground" onClick={clearPicks}>Clear all</button>
                  </span>
                </div>
                {picks.map((p) => (
                  <div key={p.label + p.html.length} className="flex items-center gap-2 rounded-lg border border-violet-500/40 bg-violet-500/10 px-2 py-1.5 text-xs">
                    <MousePointerClick className="size-3.5 shrink-0 text-violet-500" />
                    <span className="min-w-0 flex-1 truncate">{p.label}</span>
                    <select
                      aria-label="Where something new goes"
                      title="Change: edit this element (an addition goes after it). Add before / Add after: put new content on that side."
                      value={p.position}
                      onChange={(e) => setPicks((all) => all.map((q) => (q === p ? { ...q, position: e.target.value === "before" || e.target.value === "after" ? e.target.value : "" } : q)))}
                      className="h-6 shrink-0 rounded-md border bg-background px-1 text-xs"
                    >
                      <option value="">Change</option>
                      <option value="before">Add before</option>
                      <option value="after">Add after</option>
                    </select>
                    <button type="button" aria-label="Unselect" onClick={() => togglePick(p.el)} className="text-muted-foreground hover:text-foreground">
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {attachments.map((a, i) => (
                  <span key={i} className="relative">
                    <img src={a.data} alt={a.name} title={a.name} className="size-14 rounded-md border object-cover" />
                    <button
                      type="button"
                      aria-label={`Remove ${a.name}`}
                      onClick={() => setAttachments(attachments.filter((_, j) => j !== i))}
                      className="bg-background absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full border"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {attachError && <p role="alert" className="text-destructive text-xs">{attachError}</p>}
            <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => (attach(e.target.files), (e.target.value = ""))} />
            {translateToggle}
            <form className="relative" onSubmit={(e) => (e.preventDefault(), send())}>
              <textarea
                aria-label="What would you like to change?"
                placeholder={picks.length ? "What would you like to change?" : "Describe a change, or pick elements first…"}
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), send())}
                className={`${inputClass} resize-none py-2 pr-22`}
              />
              <button
                type="button"
                aria-label="Add media"
                title="Add media"
                disabled={busy || attachments.length >= MAX_ATTACHMENTS}
                onClick={() => fileInput.current?.click()}
                className={`${button("ghost", "icon")} absolute right-12 bottom-2`}
              >
                <ImagePlus />
              </button>
              <button type="submit" aria-label="Send" disabled={busy || !prompt.trim()} className={`${button("primary", "icon")} absolute right-2 bottom-2`}>
                <ArrowUp />
              </button>
            </form>
          </div>
        )}
      </section>

      {/* Preview */}
      <section className="bg-muted/30 flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <div className="flex rounded-lg border p-0.5" role="group" aria-label="View">
            {(
              [
                ["preview", Eye, "Preview"],
                ["code", Code2, "Code"],
              ] as const
            ).map(([v, Icon, label]) => (
              <button key={v} type="button" aria-label={label} title={label} aria-pressed={view === v} onClick={() => setView(v)} className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-sm ${view === v ? "bg-blue-500/10 text-blue-500" : "text-muted-foreground hover:text-foreground"}`}>
                <Icon className="size-4" />
                {v === "preview" && <span>Preview</span>}
              </button>
            ))}
          </div>
          {view === "preview" && (
            <>
          <div className="flex rounded-lg border p-0.5" role="group" aria-label="Device">
            {DEVICES.map((d, i) => (
              <button key={d.name} type="button" aria-label={d.name} title={d.name} aria-pressed={device === i} onClick={() => setDevice(i)} className={`rounded-md p-1.5 ${device === i ? "bg-muted" : "text-muted-foreground hover:text-foreground"}`}>
                <d.icon className="size-4" />
              </button>
            ))}
          </div>
          <button type="button" aria-label="Reload" title="Reload" className={button("ghost", "icon")} onClick={reload}>
            <RotateCw />
          </button>
          <button
            type="button"
            aria-pressed={instant}
            title="Render the page in this browser: AI changes show at once, no preview server"
            onClick={() => setInstant(!instant)}
            className={button(instant ? "primary" : "outline", "sm")}
          >
            <Zap /> Instant
          </button>
          <form className="min-w-40 flex-1" onSubmit={(e) => (e.preventDefault(), go(address))}>
            <input aria-label="Page" list="gitupcms-routes" className={`${inputClass} h-8`} value={address} onChange={(e) => setAddress(e.target.value)} onBlur={() => address !== path && go(address)} />
            <datalist id="gitupcms-routes">{routes.map((r) => <option key={r} value={r} />)}</datalist>
          </form>
            </>
          )}
          {canEdit && (
            <>
              <button type="button" aria-pressed={mode === "edit"} onClick={() => setMode(mode === "edit" ? "browse" : "edit")} className={button(mode === "edit" ? "primary" : "outline", "sm")}>
                <Pencil /> Edit content
              </button>
              {ai && (
                <button type="button" aria-pressed={mode === "select"} onClick={() => setMode(mode === "select" ? "browse" : "select")} className={button(mode === "select" ? "primary" : "outline", "sm")}>
                  <MousePointerClick /> Selecting {picks.length > 0 && <span className="rounded-full bg-black/20 px-1.5 tabular-nums">{picks.length}</span>}
                </button>
              )}
              <button type="button" aria-pressed={components} onClick={() => panel(components ? null : "components")} className={button(components ? "primary" : "outline", "sm")}>
                <Blocks /> Components
              </button>
              <button type="button" aria-pressed={layers} onClick={() => panel(layers ? null : "layers")} className={button(layers ? "primary" : "outline", "sm")}>
                <Layers /> Layers
              </button>
              {(mode === "edit" || edits.length > 0) && translateToggle}
              <button type="button" disabled={!edits.length || publishing} onClick={publish} className={button("primary", "sm")}>
                {publishing ? <Loader2 className="animate-spin" /> : null} Publish{edits.length ? ` (${edits.length})` : ""}
              </button>
              {deploy && <DeployButton api={api} onDone={(text, error) => say({ role: "assistant", text, error })} />}
            </>
          )}
          {view === "preview" && (
            <button type="button" aria-pressed={feedback} onClick={() => panel(feedback ? null : "feedback")} className={button(feedback ? "primary" : "outline", "sm")}>
              <MessageSquareDot /> Feedback
            </button>
          )}
          {canAdmin && (
            <button type="button" aria-label="Preview settings" title="Preview settings" aria-expanded={settings} className={button("ghost", "icon")} onClick={() => setSettings(!settings)}>
              <Settings2 />
            </button>
          )}
        </div>

        {view === "code" && <CodeView api={api} files={files} path={codePath} onOpen={setCodePath} />}
        {settings && canAdmin && view === "preview" && <PreviewSettings api={api} value={preview} onSaved={(url) => (setPreview(url), setSettings(false), go(path))} />}

        {/* Hidden, not unmounted: picks and text edits live in the frame. */}
        <div className={`relative min-h-0 flex-1 justify-center overflow-auto p-3 ${view === "code" ? "hidden" : "flex"}`}>
          {preview || localPreview || instant ? (
            <>
              {replace && (
                <Suspense fallback={null}>
                  <MediaPicker api={api} libraries={libraries} entryPath="src/pages/index.astro" onClose={() => setReplace(null)} onPick={(_, file) => file && pickImage({ file })} onUpload={(upload) => pickImage({ upload })} />
                </Suspense>
              )}
              {imageBusy && !choice && (
                <div className="bg-background absolute top-6 right-6 z-10 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm shadow-lg">
                  <Loader2 className="size-4 animate-spin" /> Replacing the image…
                </div>
              )}
              {choice && (
                <form
                  className="bg-background absolute top-6 right-6 z-10 grid w-80 gap-2 rounded-xl border p-3 text-sm shadow-lg"
                  aria-label="Where to replace the image"
                  onSubmit={(e) => (e.preventDefault(), sendImage({ ...choice.payload, in: choice.picked }))}
                >
                  <p className="font-medium">{choice.name} is named in more than one place. Change it in:</p>
                  {choice.choices.map((c) => (
                    <label key={c.file} className="flex items-start gap-2 text-xs">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={choice.picked.includes(c.file)}
                        onChange={(e) => setChoice({ ...choice, picked: e.target.checked ? [...choice.picked, c.file] : choice.picked.filter((f) => f !== c.file) })}
                      />
                      <span className="min-w-0 wrap-anywhere">
                        {c.file}
                        <span className="text-muted-foreground"> · {c.count === 1 ? "1 place" : `${c.count} places`}{c.file.startsWith("src/pages/") ? "" : " (shared: other pages may use it)"}</span>
                      </span>
                    </label>
                  ))}
                  <div className="flex justify-end gap-2">
                    <button type="button" className={button("outline", "sm")} onClick={() => (setChoice(null), reload())}>
                      Cancel
                    </button>
                    <button type="submit" className={button("primary", "sm")} disabled={!choice.picked.length || imageBusy}>
                      {imageBusy ? <Loader2 className="animate-spin" /> : null} Replace
                    </button>
                  </div>
                </form>
              )}
              {instant && instantError && (
                <div role="alert" className="bg-background absolute top-6 left-6 z-10 grid max-w-md gap-2 rounded-xl border p-3 text-sm shadow-lg">
                  <p className="font-medium">The instant preview can't render this page.</p>
                  <p className="text-muted-foreground max-h-40 overflow-auto text-xs wrap-anywhere whitespace-pre-wrap">{instantError}</p>
                  {(preview || localPreview) && (
                    <button type="button" className={`${button("outline", "sm")} justify-self-start`} onClick={() => setInstant(false)}>
                      Use the preview server
                    </button>
                  )}
                </div>
              )}
              {layers && canEdit && <LayersPanel api={`${api}/visual/edit`} page={path} doc={doc} refresh={loads} onMoved={moved} onClose={() => setLayers(false)} />}
              {feedback && <FeedbackPanel api={api} page={path} doc={doc} refresh={loads} go={go} onClose={() => setFeedback(false)} />}
              {components && canEdit && <ComponentsPanel api={`${api}/visual/edit`} page={path} doc={doc} refresh={loads} onInserted={inserted} onClose={() => setComponents(false)} />}
              {live && (
                <iframe
                  key={`live-${src.key}`}
                  ref={liveFrame}
                  title="Site preview"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
                  src={`${api}/visual/frame?path=${encodeURIComponent(src.path)}`}
                  onLoad={onLiveLoad}
                  className={`bg-background h-full rounded-lg border shadow-sm transition-[width] ${snapshot ? "invisible absolute" : ""}`}
                  style={{ width: width ? `${width}px` : "100%", maxWidth: "100%" }}
                />
              )}
              {(!live || snapshot) && (
                <iframe
                  key={instant ? "instant" : live ? "snapshot" : src.key}
                  ref={frame}
                  title={live ? "Site preview (editing copy)" : "Site preview"}
                  sandbox="allow-same-origin"
                  {...(instant || live ? { srcDoc: (instant ? instantDoc : snapshot) ?? "" } : { src: `${api}/visual/preview?path=${encodeURIComponent(src.path)}` })}
                  onLoad={onLoad}
                  className="bg-background h-full rounded-lg border shadow-sm transition-[width]"
                  style={{ width: width ? `${width}px` : "100%", maxWidth: "100%" }}
                />
              )}
              {loading && (
                <div className="text-muted-foreground absolute inset-0 grid place-items-center text-sm">
                  <Loader2 className="size-5 animate-spin" />
                </div>
              )}
            </>
          ) : (
            <p className="text-muted-foreground self-center text-sm">{canAdmin ? "Set a preview URL above to see the site." : "An admin has to set the preview URL first."}</p>
          )}
        </div>
      </section>
    </div>
  );
}

function PreviewSettings({ api, value, onSaved }: { api: string; value: string | null; onSaved: (url: string | null) => void }) {
  const [url, setUrl] = useState(value ?? "");
  const [error, setError] = useState("");
  const save = async (previewUrl: string | null) => {
    setError("");
    try {
      onSaved((await post(`${api}/visual/preview`, { previewUrl }, "PUT")).previewUrl);
    } catch (e: any) {
      setError(e.message);
    }
  };
  return (
    <form className="grid gap-2 border-b px-4 py-3" onSubmit={(e) => (e.preventDefault(), save(url))}>
      <label htmlFor="preview-url" className="text-sm font-medium">Preview URL</label>
      <p className="text-muted-foreground text-xs">
        Your deployed site, or <code>astro dev</code> (e.g. http://localhost:4321) for exact source locations. Text edits are matched to the source; scripts on the page do not run here.
      </p>
      <div className="flex gap-2">
        <input id="preview-url" className={`${inputClass} h-9`} placeholder="https://www.example.com" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="submit" className={button("primary")}>Save</button>
        {value && (
          <button type="button" className={button("outline")} onClick={() => save(null)} title="Use the repo website or astro.config site">
            <Trash2 /> Reset
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-destructive text-xs">{error}</p>}
    </form>
  );
}
