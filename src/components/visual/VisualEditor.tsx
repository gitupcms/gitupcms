import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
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
  LayoutDashboard,
  SquarePen,
  ExternalLink,
  Loader2,
  MessageSquareDot,
  Monitor,
  MousePointerClick,
  Pencil,
  RotateCw,
  Boxes,
  Settings2,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
  WandSparkles,
  X,
  Zap,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { button, inputClass, sectionLabel } from "@/components/ui/island";
import { encodeImage } from "@/components/media/encode";
import { timeAgo } from "@/lib/time";
import { chatToOpen, editorView, hasEditorPrompt, initialView, takeEditorPrompt, viewSiteUrl } from "./viewStore";
import { instantPublished, instantRender } from "@/lib/instant";
import { countImageRefs } from "@/lib/imageref";
import { Select } from "@/components/ui/select/react";
import { langName, t, type Key } from "@/lib/i18n-react";
import CodeView from "./CodeView";
import RunView, { type Run } from "./RunView";
import ComponentsPanel, { COMPONENT_DRAG, drawComments, post as postJson, setLook, type Inserted } from "./ComponentsPanel";
import LayersPanel from "./LayersPanel";
import FeedbackPanel from "./FeedbackPanel";
import DeployButton from "./DeployButton";
import type { PickerLibrary } from "@/components/editor/EntryForm";
import { layerStagedFiles } from "./staged";
import { loadStaged, stagedKeyOf } from "./stagedStore";
import Suggestions from "./Suggestions";
import { aboutCommand, CommandList, ConfirmCard, type CallState } from "./CommandCards";
import ClarifyingQuestions from "@/components/app/ClarifyingQuestions";
import { AGENTS } from "@/components/seo/Agents";
import { KIND, where, runCheck } from "@/components/seo/shared";
import { COMMANDS, matchCommands, parseCommand, type Command } from "@/lib/commands";
import type { Call, LogLine, Step } from "@/lib/commandstep";
import type { ClarifyingQuestion, QuestionAnswer } from "@/lib/questionnaire";
import { playerUrl, stillEmbed } from "@/lib/embeds";
import { clickKit, showKit } from "@/components/visual/kitPreview";
import EmbedPlayer from "@/components/visual/EmbedPlayer";
import { batches, insightPrompt, insightsFor, scanNote, type PsResult } from "@/lib/seo/pagespeed";
import { followSkill, isSpeedSkill } from "@/lib/seo/skills";
import type { Change } from "@/lib/seo/store";

// Only loaded when an image is replaced: EntryForm brings the Markdown editor along.
const MediaPicker = lazy(() => import("@/components/editor/EntryForm").then((m) => ({ default: m.MediaPicker })));

/** localPreview: with no preview URL the server runs `astro dev` for the repo itself. */
type Props = { api: string; previewUrl: string | null; deployedUrl?: string | null; localPreview: boolean; /** Scripts run in the preview, on its own subdomain (src/lib/previewproxy.ts). */ livePreview?: boolean; routes: string[]; canEdit: boolean; canAdmin: boolean; /** Cloudflare deploy is set up on this server. */ deploy: boolean; ai: boolean; files: string[]; translatable: boolean; libraries: PickerLibrary[]; /** In the Studio: an Admin view shows the site's admin (adminUrl) in a frame. */ studio?: boolean; adminUrl?: string };

type Pick = { id: number; el: Element; label: string; html: string; text: string; source?: string; /** Line of the tag in `source`. */ line?: number; /** Class lists of the closest ancestors, to find the component without a source. */ context?: string[]; /** Where an addition goes: picked by the user, or "" to let the request say (after by default). */ position: "" | "before" | "after" };
type TextEdit = { el: HTMLElement; page: string; from: string; to: string; source?: string; error?: string };
type Proposal = {
  summary: string;
  html: string[];
  /** binary: an attached image, saved at `path` and served at `url`. */
  files: { path: string; sha: string | null; content: string; edits: { search: string; replace: string }[]; binary?: boolean; url?: string }[];
  errors: string[];
  /** An admin screen to open instead of a file change (Studio). */
  admin?: string;
  /** What only the owner knows, asked before the change is written. */
  ask?: ClarifyingQuestion[];
};
type Attachment = { name: string; data: string };
/** Blob shas around a commit: undo puts `before` back while the file is still at `after`. */
type UndoFile = { path: string; before: string | null; after: string | null };
/** A command's conversation with the AI: sent back whole each turn. */
type Talk = { command: string; log: LogLine[] };
type Message =
  | { role: "user"; text: string; picks: string[]; images?: number }
  | { role: "assistant"; text: string; error?: boolean; /** An apply/undo/image failure, hidden by the next action. */ transient?: boolean; hidden?: boolean; proposal?: Proposal; state?: "pending" | "applying" | "staged" | "applied" | "discarded" | "expired" | "undoing" | "undone"; /** Stable id of a staged proposal (its file contents live in localStorage). */ sid?: string; revert?: () => void; run?: Run; undo?: UndoFile[]; review?: { number: number; url: string }; admin?: string; talk?: Talk; ask?: ClarifyingQuestion[]; calls?: Call[]; callState?: CallState; /** An invite link: shown once, not kept. */ links?: string[] };
type AssistantMessage = Extract<Message, { role: "assistant" }>;
type Chat = { id: string; title: string; at: number; messages: Message[] };

const MAX_CHATS = 30;
const MAX_ATTACHMENTS = 4;

/** Chats are kept in this browser per site and branch; unstaged file contents and live-preview handles are dropped. */
const loadChats = (key: string, stagedKey: string): Chat[] => {
  try {
    const staged = loadStaged(stagedKey);
    return JSON.parse(localStorage.getItem(key) ?? "[]").map((c: Chat) => ({
      ...c,
      messages: c.messages.map((m) => {
        if (m.role !== "assistant" || m.state !== "staged") return m;
        const files = m.sid ? staged[m.sid] : undefined;
        if (!files || !m.proposal) return { ...m, state: "discarded" as const };
        return { ...m, proposal: { ...m.proposal, files } };
      }),
    }));
  } catch {
    return [];
  }
};
const dataUrl = (path: string, base64: string) => {
  const ext = path.split(".").pop()!;
  return `data:${({ svg: "image/svg+xml", jpg: "image/jpeg" } as Record<string, string>)[ext] ?? `image/${ext}`};base64,${base64}`;
};

const storable = (messages: Message[]): Message[] =>
  messages.map((m) =>
    m.role === "user"
      ? m
      : {
          ...m,
          revert: undefined,
          links: undefined,
          callState: m.callState === "running" ? "failed" : m.callState,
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

const DEVICES: { name: Key; width: number; icon: typeof Monitor }[] = [
  { name: "visual.device.mobile", width: 390, icon: Smartphone },
  { name: "visual.device.tablet", width: 820, icon: Tablet },
  { name: "visual.device.desktop", width: 0, icon: Monitor },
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
/** Each line normalized: a <br> is a line break, the source's own wraps are not. */
const lines = (s: string) => s.split("\n").map(norm).filter(Boolean).join("\n");
/** Text as shown: <br> is a line break and blocks (a heading next to a paragraph) don't run together. */
const textOf = (el: Element): string =>
  [...el.childNodes]
    .map((n) => (n.nodeType === 3 ? (n.textContent ?? "").replace(/\s+/g, " ") : n.nodeName === "BR" ? "\n" : isElement(n) ? ((el.ownerDocument.defaultView?.getComputedStyle(n).display ?? "inline").startsWith("inline") ? textOf(n) : ` ${textOf(n)} `) : ""))
    .join("");
/** Writes `text` back with a <br> for each line break. */
const setText = (el: HTMLElement, text: string) => el.replaceChildren(...text.split("\n").flatMap((s, i) => (i ? [el.ownerDocument.createElement("br"), s] : [s])));
let pickId = 0;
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
  [clone, ...clone.querySelectorAll("*")].forEach((n) => n.hasAttribute(EMBED) && n.removeAttribute("srcdoc"));
  [clone, ...clone.querySelectorAll("*")].forEach((n) => [...n.attributes].filter((a) => a.name.startsWith("data-gitupcms") || a.name === "contenteditable").forEach((a) => n.removeAttribute(a.name)));
  const text = norm(textOf(el));
  const alt = el.getAttribute("alt") || el.getAttribute("aria-label") || "";
  const line = Number(el.closest("[data-astro-source-loc]")?.getAttribute("data-astro-source-loc")?.split(":")[0]) || undefined;
  const context: string[] = [];
  for (let a = el.parentElement; a && a.tagName !== "BODY" && context.length < 4; a = a.parentElement) if (a.getAttribute("class")) context.push(a.getAttribute("class")!.slice(0, 300));
  return { id: ++pickId, el, html: clone.outerHTML.slice(0, 3000), text: text.slice(0, 300), source: sourceOf(el), line, context, label: `${el.tagName.toLowerCase()} · ${(text || alt || t("visual.noText")).slice(0, 60)}`, position: "" };
};

const post = async (url: string, body: unknown, method = "POST") => {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({ error: t("visual.unexpected") }));
  if (!res.ok) throw new Error(json.error);
  return json.data;
};

const EMBED = "data-gitupcms-embed";
/** Players and maps can't run in the preview (src/lib/embeds.ts): a still picture instead of their error, that opens the real one. */
const stillEmbeds = (d: Document, onClick: (f: HTMLIFrameElement) => void) =>
  d.querySelectorAll<HTMLIFrameElement>(`iframe[src]:not([srcdoc])`).forEach((f) => {
    const still = f.src.startsWith(location.origin) ? null : stillEmbed(f.src, new URL(d.baseURI).host, t("visual.openEmbed"));
    if (!still) return;
    f.addEventListener("load", () => f.contentDocument?.addEventListener("click", () => onClick(f)));
    f.setAttribute(EMBED, "");
    f.setAttribute("srcdoc", still);
  });

/** What was said in this chat, for the AI to understand "add these" or an answer to its question. */
const conversationOf = (messages: Message[]): LogLine[] =>
  messages.filter((m) => m.role === "user" || !(m.hidden || m.transient || m.error)).slice(-12).map((m) => ({
    role: m.role,
    text: (m.role === "user" ? m.text : [m.text, ...(m.ask ?? []).map((q) => q.question), m.state ? `(${m.state})` : ""].filter(Boolean).join("\n")).slice(0, 2000),
  }));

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

export default function VisualEditor({ api, previewUrl: initialPreview, deployedUrl: initialDeployed, localPreview, livePreview, routes, canEdit, canAdmin, deploy, ai, files, translatable, libraries, studio, adminUrl }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  // Desktop only: hides the chat column so the preview fills the screen; remembered across visits.
  const [chatHidden, setChatHidden] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem("visualChatHidden") === "1");
  const toggleChat = () => setChatHidden((h) => (localStorage.setItem("visualChatHidden", h ? "0" : "1"), !h));
  const [preview, setPreview] = useState(initialPreview);
  const [deployed, setDeployed] = useState(initialDeployed ?? null);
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
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachError, setAttachError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  // Replace image: the image and its URL while the media library is open, then which files to change when several name it.
  const [replace, setReplace] = useState<{ img: HTMLImageElement; url: string } | null>(null);
  const [choice, setChoice] = useState<{ payload: Record<string, unknown>; name: string; choices: { file: string; count: number }[]; picked: string[] } | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const historyKey = `gitupcms-ai-chats:${api}`;
  const stagedKey = stagedKeyOf(api);
  const [chats, setChats] = useState<Chat[]>(() => loadChats(historyKey, stagedKey));
  // A reload goes on in the chat that was open.
  const [chatId, setChatId] = useState<string>(() => chatToOpen(chats, editorView(api).chat.get(), (c) => c.messages.some((m) => m.role === "assistant" && m.state === "staged"), hasEditorPrompt(api))?.id ?? crypto.randomUUID());
  useEffect(() => editorView(api).chat.set(chatId), [api, chatId]);
  const [messages, setMessages] = useState<Message[]>(() => chats.find((c) => c.id === chatId)?.messages ?? []);
  const latest = useRef(messages);
  latest.current = messages;
  const [showHistory, setShowHistory] = useState(false);
  const [prompt, setPrompt] = useState("");
  const commands = useMemo(() => COMMANDS.filter((c) => canAdmin || !c.admin), [canAdmin]);
  // The list while a command is typed; Escape closes it until the text changes.
  const [commandAt, setCommandAt] = useState(0);
  const [commandsClosed, setCommandsClosed] = useState(false);
  const offered = commandsClosed ? [] : matchCommands(prompt, commands, aboutCommand);
  const chosen = offered[Math.min(commandAt, offered.length - 1)];
  const type = (text: string) => (setPrompt(text), setCommandAt(0), setCommandsClosed(false));
  const [queued, setQueued] = useState<string[]>([]);
  const promptTaken = useRef(false);
  // Components dropped on the chat: the AI edits their files. They stay (every send) until removed with the X.
  const [comps, setComps] = useState<string[]>([]);
  const [dropping, setDropping] = useState(false);
  const [busy, setBusy] = useState(false);
  // While the AI or an apply/undo runs, the chat can't be switched (its answer would land in another chat).
  const locked = busy || messages.some((m) => m.role === "assistant" && (m.state === "applying" || m.state === "undoing"));
  const [run, setRun] = useState<Run | null>(null);
  const viewStore = useMemo(() => editorView(api), [api]);
  const [view, setView] = useState<"preview" | "code" | "admin">("preview");
  // The admin frame stays mounted once opened, so a half-filled form survives switching views.
  const adminFrame = useRef<HTMLIFrameElement>(null);
  const [adminSrc, setAdminSrc] = useState<string | null>(null);
  const savedAdminPath = () => {
    const saved = viewStore.admin.get();
    return saved.startsWith("/") && adminUrl && saved.startsWith(adminUrl) ? saved : null;
  };
  const openAdmin = (screen?: string) => {
    setView("admin");
    viewStore.tab.set("admin");
    if (!screen || !adminUrl) return setAdminSrc((s) => s ?? savedAdminPath() ?? adminUrl ?? null);
    const url = screen.startsWith("?") ? adminUrl + screen : screen;
    if (adminFrame.current?.contentWindow) adminFrame.current.contentWindow.location.href = url;
    else setAdminSrc(url);
  };
  const onAdminLoad = () => {
    try {
      const loc = adminFrame.current?.contentWindow?.location;
      if (!loc || loc.origin !== location.origin) return;
      viewStore.admin.set(loc.pathname + loc.search + loc.hash);
    } catch {}
  };
  /** After publishing: a content list in the admin frame shows the new files. Other screens may hold a half-filled form. */
  const reloadAdminList = () => {
    try {
      const loc = adminFrame.current?.contentWindow?.location;
      if (loc && /\/collection\/[^/]+\/?$/.test(loc.pathname)) loc.reload();
    } catch {}
  };
  const selectView = (v: "preview" | "code" | "admin") => {
    if (v === "admin") return openAdmin();
    viewStore.tab.set(v);
    setView(v);
  };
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
    <label className="text-muted-foreground flex items-center gap-1.5 text-xs" title={t("visual.translateHint")}>
      <input type="checkbox" className="size-4 accent-current" checked={translate} onChange={(e) => setTranslate(e.target.checked)} />
      {t("visual.translate")}
    </label>
  );
  // ?preview=1 opens the Preview URL setting (links from Gitupcms Marketing's "no address" warning).
  const [settings, setSettings] = useState(
    (new URLSearchParams(location.search).has("preview") || (!initialPreview && !localPreview && localStorage.getItem("gitupcms-instant") === "0")) && canAdmin,
  );
  const [loading, setLoading] = useState(true);
  // Instant preview: the page is rendered in this browser (src/lib/instant.ts), with unsaved AI changes on top.
  // Renders in the browser, no preview server. On unless turned off, or the live preview (scripts running) is available.
  const [instant, setInstantState] = useState(() => (localStorage.getItem("gitupcms-instant") ?? (livePreview && (initialPreview || localPreview) ? "0" : "1")) !== "0");
  const [instantDoc, setInstantDoc] = useState<string | null>(null);
  const [instantError, setInstantError] = useState("");
  // Pending and staged proposals are layered over the repo here, earlier changes first, also when the instant preview is on.
  const liveStates = ["pending", "applying", "staged"];
  const stagedMessages = messages.filter((m) => m.role === "assistant" && m.state === "staged" && m.proposal?.files.length);
  const stagedCount = stagedMessages.length;
  const publishCount = stagedCount + edits.length;
  const overrides = useMemo(() => {
    const lists = messages.flatMap((m) => (m.role === "assistant" && liveStates.includes(m.state ?? "") && m.proposal ? [m.proposal.files] : []));
    return layerStagedFiles(lists, (path, content) => dataUrl(path, content));
  }, [messages, chatId]);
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

  // Opening a chat from History sets its stored messages: not a change, so its time stays.
  const opened = useRef(messages.length > 0);
  useEffect(() => {
    if (opened.current) return void (opened.current = false);
    if (!messages.length) return;
    setChats((all) => {
      const title = (messages.find((m) => m.role === "user")?.text ?? t("visual.chat")).slice(0, 80);
      const next = [{ id: chatId, title, at: Date.now(), messages: storable(messages) }, ...all.filter((c) => c.id !== chatId)].slice(0, MAX_CHATS);
      try {
        localStorage.setItem(historyKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [messages]);

  const hydrated = useRef(false);
  useEffect(() => {
    if (hydrated.current && path) viewStore.path.set(path);
  }, [path]);
  useEffect(() => {
    const search = location.search;
    const forcedPreview = new URLSearchParams(search).has("preview") || new URLSearchParams(search).get("view") === "preview";
    const v = initialView(viewStore.tab.get(), search, studio, adminUrl);
    if (v === "preview") {
      setView("preview");
      if (forcedPreview) viewStore.tab.set("preview");
    }
    if (v === "code") setView("code");
    if (v === "admin" && adminUrl) {
      setView("admin");
      setAdminSrc(savedAdminPath() ?? adminUrl);
    }
    const rawDevice = viewStore.device.get();
    const savedDevice = Number(rawDevice);
    if (rawDevice !== "" && Number.isInteger(savedDevice) && savedDevice >= 0 && savedDevice < DEVICES.length) setDevice(savedDevice);
    const savedPath = viewStore.path.get();
    if (!new URLSearchParams(location.search).has("path") && savedPath.startsWith("/")) {
      setPath(savedPath);
      setAddress(savedPath);
      setSrc({ path: savedPath, key: 0 });
    }
    hydrated.current = true;
  }, []);
  // A prompt handed over by Gitupcms Marketing (PageSpeed "Fix with AI") is sent once, after hydration.
  useEffect(() => {
    if (promptTaken.current) return;
    promptTaken.current = true;
    const text = takeEditorPrompt(api);
    if (text) setQueued([text]);
  }, [api]);
  // The same from the Admin tab's frame (openInEditor): it joins this chat; several wait their turn.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || !adminFrame.current || e.source !== adminFrame.current.contentWindow) return;
      const m = e.data;
      if (m?.gitupcms === "prompt" && typeof m.text === "string") setQueued((q) => (q.includes(m.text) ? q : [...q, m.text]));
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);

  const doc = () => frame.current?.contentDocument ?? null;
  const go = (to: string) => {
    const p = to.startsWith("/") ? to : `/${to}`;
    setAddress(p);
    setLoading(true);
    setSrc((s) => ({ path: p, key: s.key + 1 }));
  };
  // A new action hides the last apply/undo failure.
  const settle = (all: Message[]) => all.map((m) => (m.role === "assistant" && m.transient && !m.hidden ? { ...m, hidden: true } : m));
  const say = (m: Message) => setMessages((all) => [...settle(all), m]);
  const dismiss = () => setMessages(settle);
  // Unsaved text edits and staged AI changes live only in this browser.
  useEffect(() => {
    if (!edits.length && !stagedCount) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [edits.length, stagedCount]);

  // Keep staged proposal file contents across reloads (other chats' staged entries stay in the same key).
  useEffect(() => {
    const activeSids = new Set(messages.flatMap((m) => (m.role === "assistant" && m.sid ? [m.sid] : [])));
    const stagedSids = new Set(messages.flatMap((m) => (m.role === "assistant" && m.state === "staged" && m.sid ? [m.sid] : [])));
    try {
      const stored = loadStaged(stagedKey);
      for (const sid of Object.keys(stored)) if (activeSids.has(sid) && !stagedSids.has(sid)) delete stored[sid];
      for (const m of messages) if (m.role === "assistant" && m.state === "staged" && m.sid && m.proposal) stored[m.sid] = m.proposal.files;
      if (Object.keys(stored).length) localStorage.setItem(stagedKey, JSON.stringify(stored));
      else localStorage.removeItem(stagedKey);
    } catch {}
  }, [messages, stagedKey]);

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
      // An address with no page: the old page goes, the message says why.
      .catch((e: Error & { notFound?: boolean }) => !stale && (setInstantError(e.message), e.notFound && setInstantDoc(""), setLoading(false)));
    return () => void (stale = true);
  }, [instant, src, overrides]);

  // Hover outlines belong to the current mode only.
  useEffect(() => {
    doc()?.querySelectorAll("[data-gitupcms-hover]").forEach((e) => e.removeAttribute("data-gitupcms-hover"));
    if (doc()) showKit(doc()!, mode === "browse");
  }, [mode]);

  // The player opened over a still picture of the preview; one at a time.
  const [player, setPlayer] = useState<HTMLIFrameElement | null>(null);
  useEffect(() => setPlayer(null), [mode, path]);
  const openEmbed = (f: HTMLIFrameElement) => (state.current.mode === "browse" ? setPlayer(f) : state.current.mode === "select" ? togglePick(f) : undefined);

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
    const before = [...el.childNodes].map((n) => n.cloneNode(true));
    const known = state.current.edits.find((e) => e.el === el);
    const from = known?.from ?? lines(textOf(el));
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
        if (cancelled) el.replaceChildren(...before);
        const to = lines(textOf(el));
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
    stillEmbeds(d, openEmbed);
    showKit(d, state.current.mode === "browse");
    setPicks([]);

    // Unsaved text edits of this page come back after a reload or navigation.
    const page = current ?? state.current.path;
    const leaves = [...d.body.querySelectorAll("*")].filter((e) => textLeaf(e) === e) as HTMLElement[];
    setEdits((all) =>
      all.map((e) => {
        if (e.page !== page) return e;
        let el: HTMLElement | undefined = leaves.find((l) => lines(textOf(l)) === e.from);
        if (!el) {
          const walk = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n && !el; n = walk.nextNode()) if (norm(n.textContent) === e.from) el = wrapText(n as Text);
        }
        if (!el) return e;
        setText(el, e.to);
        el.setAttribute("data-gitupcms-edited", "");
        return { ...e, el };
      }),
    );

    const tool = d.createElement("button");
    tool.type = "button";
    tool.textContent = t("visual.replaceImage");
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
          if (clickKit(ev.target)) return;
          if (!link) return;
          ev.preventDefault();
          // In-page anchors scroll; resolved against the copy's base they would point at the CMS.
          const hash = link.getAttribute("href")!;
          if (hash.startsWith("#")) return void (hash.length > 1 ? d.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView() : d.defaultView?.scrollTo({ top: 0 }));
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

  // The page shown now: in the live preview its own links move on without a new src.
  const reload = () => {
    setLoading(true);
    setSrc((s) => ({ path: state.current.path, key: s.key + 1 }));
  };
  // A swapped image shows the new file's /raw URL, which maps to no file in the code: it waits for the reload.
  const chooseImage = (img: HTMLImageElement) =>
    img.hasAttribute("data-gitupcms-replacing") ? say({ role: "assistant", text: t("visual.stillReplacing"), error: true, transient: true }) : setReplace({ img, url: img.currentSrc || img.src });
  /** Shows the new image at once and commits it (or asks which files to change first); a reload shows the result. */
  const sendImage = async (payload: Record<string, unknown>, img?: HTMLImageElement, shown?: string) => {
    setImageBusy(true);
    dismiss();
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
      say({ role: "assistant", text: t("visual.replacedImage", { image: res.image, files: res.files.join(", ") }), state: "applied", undo: res.undo?.length ? res.undo : undefined, review: res.review });
      reload();
    } catch (err: any) {
      setChoice(null);
      say({ role: "assistant", text: err.message, error: true, transient: true });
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
      say({ role: "assistant", text: err.message, error: true, transient: true });
    }
  };
  const inserted = (r: Inserted) => {
    say({ role: "assistant", text: t("visual.added", { name: r.name, file: r.file }), state: "applied", undo: r.undo, review: r.review });
    // The panels re-read the page file now, not only when the frame loads.
    setLoads((n) => n + 1);
    reload();
  };
  const moved = (r: Inserted) => {
    say({ role: "assistant", text: t("visual.movedIn", { name: r.name, file: r.file }), state: "applied", undo: r.undo, review: r.review });
    // The panels re-read the page file now, not only when the frame loads.
    setLoads((n) => n + 1);
    reload();
  };
  const discardEdits = () => {
    setEdits([]);
    reload();
  };

  const publish = async () => {
    const pending = state.current.edits;
    const staged = messages.flatMap((m) => (m.role === "assistant" && m.state === "staged" && m.proposal?.files.length ? [m.proposal] : []));
    if (!pending.length && !staged.length) return;
    const count = staged.length + pending.length;
    setPublishing(true);
    dismiss();
    const summary = count === 1 ? (staged.length ? staged[0].summary || t("visual.hereIsChange") : `Edit text on ${pending[0].page}`) : "";
    try {
      const res = await post(`${api}/visual/edit`, {
        action: "publish",
        files: staged.flatMap((p) => p.files.map(({ path, sha, content, binary, edits }) => ({ path, sha, content, binary, edits }))),
        edits: pending.map(({ page, from, to, source }) => ({ page, from, to, source })),
        translate,
        message: summary,
        count,
      });
      // Before the proposals leave `overrides`. Sent for review it is not on this branch yet.
      if (!res.review) instantPublished(api, res.contents ?? {}, res.saved ?? []);
      const failed: TextEdit[] = [];
      const left = [...pending];
      for (const f of res.failed ?? []) {
        const k = left.findIndex((b) => b.from === f.from);
        if (k >= 0) failed.push({ ...left.splice(k, 1)[0], error: f.reason });
      }
      // Edits made while publishing stay; one on an element just saved now starts from the saved text.
      const done = pending.filter((e) => !failed.some((f) => f.el === e.el));
      setEdits((all) => {
        const newer = all.filter((e) => !pending.includes(e));
        return [
          ...failed.filter((f) => !newer.some((e) => e.el === f.el)),
          ...newer.map((e) => ({ ...e, from: done.find((p) => p.el === e.el)?.to ?? e.from })).filter((e) => e.from !== e.to),
        ];
      });
      // Staged proposals become published (in the repo, from the same commit); their contents leave localStorage.
      const publishedSids = messages.flatMap((m) => (m.role === "assistant" && m.state === "staged" && m.sid ? [m.sid] : []));
      setMessages((all) => all.map((m) => (m.role === "assistant" && m.state === "staged" ? { ...m, state: "applied", revert: undefined, sid: undefined } : m)));
      try {
        const stored = loadStaged(stagedKey);
        publishedSids.forEach((sid) => delete stored[sid]);
        if (Object.keys(stored).length) localStorage.setItem(stagedKey, JSON.stringify(stored));
        else localStorage.removeItem(stagedKey);
      } catch {}
      reloadAdminList();
      const undo: UndoFile[] = res.undo ?? [];
      const reviews: { number: number; url: string }[] = res.review ? [res.review] : [];
      const saved: string[] = res.saved ?? [];
      say({
        role: "assistant",
        error: failed.length > 0 || (res.translateErrors?.length ?? 0) > 0,
        state: undo.length || reviews.length ? "applied" : undefined,
        undo: undo.length ? undo : undefined,
        review: reviews[0],
        text: [
          saved.length ? t(reviews.length ? "visual.sentEdits" : "visual.published", { n: count - failed.length, files: saved.join(", ") }) : "",
          failed.length ? t("visual.editsFailed", { n: failed.length }) : "",
          res.skipped?.length ? t("visual.stagedSkipped", { files: res.skipped.join(", ") }) : "",
          res.translateErrors?.length ? t("visual.notTranslated", { errors: res.translateErrors.join("; ") }) : "",
        ].filter(Boolean).join(" "),
      });
    } catch (err: any) {
      say({ role: "assistant", text: err.message, error: true, transient: true });
    } finally {
      setPublishing(false);
    }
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
          const value = img.getAttribute(attr);
          const hit = value && images.find((i) => countImageRefs(`"${value}"`, i.url.split("/").pop()!) > 0);
          if (hit) img.setAttribute(attr, hit.data);
        }
      p.el.replaceWith(...nodes);
      stillEmbeds(doc()!, openEmbed);
      showKit(doc()!, state.current.mode === "browse");
      undo.push(() => (nodes[0].replaceWith(p.el), nodes.slice(1).forEach((n) => n.remove())));
    });
    return () => undo.reverse().forEach((u) => u());
  };

  /** Posts to an endpoint that answers in events (progress, then the result), showing them as they come. A failure carries its run. */
  const streamed = async <T,>(url: string, body: unknown): Promise<{ data: T; run: Run }> => {
    let live: Run = { steps: [], current: 0, actions: [], thoughts: "", started: Date.now() };
    const update = (patch: Partial<Run>) => setRun((live = { ...live, ...patch }));
    update({});
    try {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok || !response.body) throw new Error((await response.json().catch(() => ({}))).error ?? t("visual.unexpected"));
      // NDJSON: progress events, then the result (or an error).
      let res: T | null = null;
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
      if (!res) throw new Error(t("visual.cutOff"));
      return { data: res, run: { ...live, ended: Date.now() } };
    } catch (err: any) {
      throw Object.assign(err, { run: live.steps.length ? { ...live, ended: Date.now(), failed: true } : undefined });
    } finally {
      setRun(null);
    }
  };

  /**
   * Asks the AI for a file change and puts its answer in the chat. `staged`: applied at once (a command's fixes), on top
   * of `base`, the proposals staged earlier in the same command. `title` goes above the answer.
   */
  const propose = async (instruction: string, o: { picked?: Pick[]; images?: Attachment[]; files?: string[]; base?: Proposal[]; staged?: boolean; title?: string; conversation?: LogLine[] } = {}) => {
    const { picked = [], images = [], files = [], base = [] } = o;
    // Staged changes are the base for this request, so the AI edits on top of them.
    const lists = [...latest.current.flatMap((m) => (m.role === "assistant" && m.state === "staged" && m.proposal && !base.includes(m.proposal) ? [m.proposal] : [])), ...base].map((p) => p.files.filter((f) => !f.binary));
    const layered = layerStagedFiles(lists, () => "");
    const staged = [...new Set(lists.flatMap((fs) => fs.map((f) => f.path)))].map((path) => ({ path, content: layered[path] }));
    const { data: res, run } = await streamed<Proposal>(`${api}/visual/edit`, {
      action: "ai",
      instruction,
      page: state.current.path,
      elements: picked.map(({ html, text, source, line, position, context }) => ({ html, text, source, line, position, context })),
      attachments: images,
      components: files,
      translate,
      staged,
      conversation: o.conversation,
      mayAsk: !o.staged,
    });
    const shown = res.files.filter((f) => f.binary).map((f) => ({ url: f.url!, data: dataUrl(f.path, f.content) }));
    // Instant renders from `overrides`; otherwise the server's HTML replaces the picked elements.
    const revert = instant || !res.files.length ? undefined : previewHtml(picked, res.html, shown);
    const admin = studio ? res.admin : undefined;
    if (admin) openAdmin(admin);
    const ask = res.ask?.length ? res.ask : undefined;
    const text = res.summary || (ask ? "" : res.files.length ? t("visual.hereIsChange") : t("visual.couldNotChange"));
    say({
      role: "assistant",
      text: o.title ? `${o.title}\n${text}` : text,
      // Red is for what went wrong: a question, or the reason nothing was changed, is an answer.
      error: !res.files.length && !admin && !ask && (!res.summary || res.errors.length > 0),
      admin,
      ask,
      proposal: res,
      state: !res.files.length ? undefined : o.staged ? "staged" : "pending",
      sid: res.files.length && o.staged ? crypto.randomUUID() : undefined,
      revert,
      run,
    });
    return res;
  };

  /** `instruction`: a fixed request (Delete) that leaves the typed prompt and attachments alone. */
  const send = async (instruction?: string, typedCommand?: string) => {
    const typed = instruction === undefined;
    const text = (instruction ?? typedCommand ?? prompt).trim();
    if (!text || locked) return;
    const command = typed ? parseCommand(text, commands) : null;
    const last = latest.current.at(-1);
    // A command's conversation goes on until its work is handed over (an edit, a screen) or another command starts.
    const talk = typed && !command && !picks.length && last?.role === "assistant" ? last.talk : undefined;
    const picked = state.current.picks;
    const images = typed && !talk && !command ? attachments : [];
    const files = typed && !talk && !command ? comps : [];
    const conversation = conversationOf(latest.current);
    say({ role: "user", text, picks: [...(command || talk ? [] : picked.map((p) => p.label)), ...files.map((f) => f.split("/").pop()!)], images: images.length || undefined });
    if (typed) setPrompt("");
    if (images.length) setAttachments([]);
    setShowHistory(false);
    setBusy(true);
    try {
      if (command) await runCommand(command.command, command.rest);
      else if (talk) {
        closeCards();
        await step({ command: talk.command, log: [...talk.log, { role: "user", text }] });
      } else {
        closeCards();
        const res = await propose(text, { picked, images, files, conversation });
        // Asked back: the answer is still about the same selection and images.
        if (res.ask?.length) setAttachments((a) => (a.length ? a : images));
        else clearPicks();
      }
    } catch (err: any) {
      say({ role: "assistant", text: err.message, error: true, run: err.run, talk });
      // The request is kept to send again.
      if (typed) setPrompt((p) => p || text), setAttachments((a) => (a.length ? a : images));
    }
    setBusy(false);
  };

  /** An answered (or passed over) question or confirmation can't be used again. */
  const closeCards = () => {
    for (const m of latest.current) if (m.role === "assistant" && m.callState === "pending") dropProposed(m);
    setMessages((all) => all.map((m) => (m.role === "assistant" && (m.ask || m.callState === "pending") ? { ...m, ask: undefined, callState: m.calls ? "declined" : undefined } : m)));
  };
  /** SEO fixes wait on the server for approval: declined here, they must not stay in the SEO panel. */
  const dropProposed = (m: AssistantMessage) => {
    for (const c of m.calls ?? []) if (c.op === "seo.approve") void post(`${api}/seo`, { action: "reject", ids: c.input.ids }).catch(() => {});
  };

  /** One turn of a command the AI leads (src/pages/api/…/visual/command.ts). */
  const step = async (talk: Talk) => {
    const { data, run } = await streamed<Step & { log: LogLine[] }>(`${api}/visual/command`, { action: "step", command: talk.command, log: talk.log, page: state.current.path });
    const next: Talk = { command: talk.command, log: [...talk.log, ...data.log] };
    // Handed over to the file editor or a screen: what is typed next is a normal request again.
    const over = data.edit || data.open;
    if (data.say || !over) say({ role: "assistant", text: data.say, run, ask: data.ask, calls: data.calls, callState: data.calls ? "pending" : undefined, talk: over ? undefined : next, admin: data.open });
    if (data.open) openAdmin(data.open);
    if (data.edit) {
      const res = await propose(data.edit);
      if (res.files.length && data.page) selectView("preview"), go(data.page);
    }
  };
  /** Runs work started from a card, with the chat locked and its failure shown. */
  const work = async (fn: () => Promise<unknown>, talk?: Talk) => {
    setBusy(true);
    try {
      await fn();
    } catch (err: any) {
      say({ role: "assistant", text: err.message, error: true, run: err.run, talk });
    }
    setBusy(false);
  };
  const answer = (m: AssistantMessage, answers: QuestionAnswer[]) => {
    const text = answers.map((a) => `${a.question}${m.talk ? " " : "\n"}${[...a.selected, a.custom.split("\n").map((l) => l.trim()).filter(Boolean).join("\n")].filter(Boolean).join(", ") || t("cmd.skipped")}`).join("\n");
    // Asked by the file editor: the answer is the next message of the chat.
    if (!m.talk) return void send(undefined, text);
    closeCards();
    say({ role: "user", text, picks: [] });
    void work(() => step({ command: m.talk!.command, log: [...m.talk!.log, { role: "user", text }] }), m.talk);
  };
  const confirmCalls = (i: number, m: AssistantMessage) =>
    work(async () => {
      setProposal(i, { callState: "running" });
      let results: { op: string; ok: boolean; text: string; private?: string }[];
      try {
        ({ results } = await post(`${api}/visual/command`, { action: "run", calls: m.calls }));
      } catch (e) {
        setProposal(i, { callState: "pending" });
        throw e;
      }
      const ok = results.every((r) => r.ok);
      setProposal(i, { callState: ok ? "done" : "failed", links: results.flatMap((r) => (r.private ? [new URL(r.private, location.origin).href] : [])) });
      if (ok) reload();
      if (m.talk) await step({ command: m.talk.command, log: [...m.talk.log, ...results.map((r): LogLine => ({ role: "result", text: `${r.op}: ${r.ok ? "done" : "failed"}. ${r.text}` }))] });
      else if (!ok) throw new Error(results.at(-1)!.text);
    }, m.talk);
  const declineCalls = (i: number, m: AssistantMessage) => {
    dropProposed(m);
    setProposal(i, { callState: "declined", talk: m.talk && { ...m.talk, log: [...m.talk.log, { role: "result", text: "The owner declined." }] } });
  };

  // A command that works through several findings can be stopped between them.
  const stopped = useRef(false);
  const [stopping, setStopping] = useState(false);
  const [isSpeedRun, setSpeedRun] = useState(false);
  const startDeploy = useRef<(() => void) | null>(null);
  const runCommand = async (c: Command, rest: string) => {
    closeCards();
    stopped.current = false;
    if (c.kind === "agent") return step({ command: c.id, log: rest ? [{ role: "user", text: rest }] : [] });
    if (c.kind === "local") {
      if (c.id === "help") return say({ role: "assistant", text: commands.map((x) => `/${x.id}: ${aboutCommand(x.id)}`).join("\n") });
      if (c.id === "publish") return publishCount ? publish() : say({ role: "assistant", text: t("cmd.nothingToPublish") });
      return startDeploy.current ? startDeploy.current() : say({ role: "assistant", text: t("cmd.noDeploy"), error: true });
    }
    const wish = rest ? ` The owner adds: ${rest}` : "";
    if (isSpeedSkill(c.skill)) {
      const skill = c.skill;
      setRun({ steps: [t("cmd.scanning")], current: 0, actions: [], thoughts: "", started: Date.now() });
      let scan: { url: string; result: PsResult };
      try {
        const build = await fetch(`${api}/deploy?builds=1`).then((r) => r.json()).catch(() => null);
        if (scanNote(build?.data) === "building") return say({ role: "assistant", text: t("seo.ps.building") });
        scan = await post(`${api}/seo`, { action: "pagespeed", strategy: /\b(desktop|masaüstü|escritorio|ordinateur)\b/i.test(rest) ? "desktop" : "mobile", force: true });
      } finally {
        setRun(null);
      }
      const { performance, accessibility, bestPractices, seo } = scan.result.scores;
      const found = insightsFor(skill, scan.result.insights) ?? [];
      say({ role: "assistant", text: `${t("cmd.scores", { performance: performance ?? "–", accessibility: accessibility ?? "–", bestPractices: bestPractices ?? "–", seo: seo ?? "–" })}\n${found.length ? t("cmd.found", { n: found.length }) : t("cmd.nothingFound")}` });
      const fixes: Proposal[] = [];
      setStopping(false), setSpeedRun(true);
      let fixed = 0;
      const queue = batches(found);
      for (let group = queue.shift(); group && !stopped.current; group = queue.shift()) {
        const title = group.map((i) => i.title).join("\n");
        try {
          const res = await propose(`${insightPrompt(group, scan.url, skill, langName())}${wish}`, { staged: true, base: fixes, title });
          if (res.files.length) fixes.push(res), (fixed += group.length);
        } catch (e: any) {
          // A few that fail together get their turn one by one; one that fails alone leaves the others theirs.
          if (group.length > 1) queue.unshift(...group.map((i) => [i]));
          else say({ role: "assistant", text: `${title}\n${e.message}`, error: true, run: e.run });
        }
      }
      setSpeedRun(false);
      if (found.length) say({ role: "assistant", text: t(fixed ? "cmd.fixed" : "cmd.noneFixed", { n: fixed, total: found.length }) });
      return;
    }
    const agent = AGENTS.find((a) => a.id === c.skill)!;
    setRun({ steps: [t("cmd.checking"), t("cmd.writing")], current: 0, actions: [], thoughts: "", started: Date.now() });
    try {
      const found = (await runCheck(`${api}/seo`)).findings.filter(agent.match).length;
      if (!found && !rest) return say({ role: "assistant", text: t("seo.agentAllGood", { name: t(agent.nameKey) }) });
      setRun((r) => r && { ...r, current: 1 });
      const r = await post(`${api}/seo`, { action: "ask", prompt: `${agent.improve} ${followSkill(agent.id)}${wish}`.slice(0, 2000) });
      const changes: Change[] = r.ids.length && !r.applied && !r.review ? (await post(`${api}/seo`, { action: "state" })).proposed.filter((p: Change) => r.ids.includes(p.id)) : [];
      say({
        role: "assistant",
        text: [r.reply, r.applied?.length ? t("seo.committedMany", { n: r.applied.length }) : !r.ids.length ? t("seo.noChangesProposed") : ""].filter(Boolean).join("\n"),
        ...(changes.length ? { calls: [{ op: "seo.approve", title: t("cmd.approve", { n: changes.length }), input: { ids: changes.map((x) => x.id), changes: changes.map((x) => `${KIND(x.kind)} · ${where(x)}: ${x.after}`) } }], callState: "pending" as const } : {}),
      });
    } finally {
      setRun(null);
    }
  };

  // Send the queued prompt once the AI chat and the preview are ready, so the user sees it in the chat.
  const previewReady = !loading || (!preview && !localPreview && !instant);
  useEffect(() => {
    const next = queued[0];
    if (!next || !canEdit || !ai || !previewReady || locked) return;
    setQueued((q) => q.slice(1));
    void (parseCommand(next, commands) ? send(undefined, next) : send(next));
  }, [queued, canEdit, ai, previewReady, locked, preview, localPreview, instant, loading]);

  const setProposal = (i: number, patch: Partial<Extract<Message, { role: "assistant" }>>) =>
    setMessages((all) => all.map((m, j) => (j === i && m.role === "assistant" ? { ...m, ...patch } : m)));

  const dropStaged = (sid?: string) => {
    if (!sid) return;
    try {
      const stored = loadStaged(stagedKey);
      delete stored[sid];
      if (Object.keys(stored).length) localStorage.setItem(stagedKey, JSON.stringify(stored));
      else localStorage.removeItem(stagedKey);
    } catch {}
  };

  const apply = (i: number) => {
    const m = messages[i];
    if (m.role !== "assistant" || !m.proposal) return;
    dismiss();
    // Staged only: nothing is committed until Publish; the preview keeps showing it through `overrides`.
    setProposal(i, { state: "staged", sid: m.sid ?? crypto.randomUUID() });
  };

  const undo = async (i: number) => {
    const m = messages[i];
    if (m.role !== "assistant") return;
    if (m.state === "staged") {
      dismiss();
      dropStaged(m.sid);
      m.revert?.();
      setProposal(i, { state: "undone", revert: undefined, sid: undefined });
      return;
    }
    if (!m.undo) return;
    dismiss();
    setProposal(i, { state: "undoing" });
    try {
      await post(`${api}/visual/edit`, { action: "undo", files: m.undo, message: m.proposal?.summary || m.text });
      setProposal(i, { state: "undone", revert: undefined });
      reload();
    } catch (err: any) {
      setProposal(i, { state: "applied" });
      say({ role: "assistant", text: err.message, error: true, transient: true });
    }
  };

  /** A later applied change touched one of this change's files: undoing this one would clobber it, so the newer goes first. */
  const newerChange = (i: number) => {
    const m = messages[i];
    if (m.role !== "assistant" || !m.undo) return false;
    const paths = new Set(m.undo.map((u) => u.path));
    return messages.slice(i + 1).some((n) => n.role === "assistant" && n.state === "applied" && n.undo?.some((u) => paths.has(u.path)));
  };

  const discard = (i: number) => {
    const m = messages[i];
    if (m.role === "assistant") {
      dropStaged(m.sid);
      m.revert?.();
    }
    setProposal(i, { state: "discarded", revert: undefined, sid: undefined });
  };

  const attach = async (files: FileList | null) => {
    setAttachError("");
    const room = MAX_ATTACHMENTS - attachments.length;
    try {
      const added = await Promise.all([...(files ?? [])].filter((f) => f.type.startsWith("image/")).slice(0, room).map(readImage));
      if (added.some((a) => a.data.length > 5 * 1024 * 1024 * 1.37)) throw new Error(t("visual.imageSize"));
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
      opened.current = true;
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
    <div className={studio ? "flex h-[calc(100dvh-3.5rem)] flex-col md:h-dvh lg:flex-row" : "-m-4 flex h-[calc(100dvh-3.5rem)] flex-col md:-m-6 lg:flex-row"}>
      {/* Chat */}
      <section
        className={`flex min-h-0 min-w-0 flex-col border-b lg:w-[360px] lg:shrink-0 lg:border-r lg:border-b-0 ${chatHidden ? "lg:hidden" : ""} ${dropping ? "ring-primary ring-2 ring-inset" : ""}`}
        onDragOver={(e) => e.dataTransfer.types.includes(COMPONENT_DRAG) && (e.preventDefault(), setDropping(true))}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)}
        onDrop={(e) => {
          const path = e.dataTransfer.getData(COMPONENT_DRAG);
          if (!path) return;
          e.preventDefault();
          setDropping(false);
          setComps((all) => (all.includes(path) || all.length >= 4 ? all : [...all, path]));
        }}
      >
        <div className="flex items-center gap-1 border-b px-2 py-2">
          <a href={api.replace(/^\/api/, "")} aria-label={t("visual.backToSite")} title={t("common.back")} className={button("ghost", "icon")}>
            <ArrowLeft />
          </a>
          <WandSparkles className="ml-1 size-4 shrink-0" />
          <h1 className="ml-1 truncate text-sm font-semibold">{t("nav.aiEditor")}</h1>
          <span className="ml-auto flex shrink-0 items-center">
            <button type="button" aria-label={t("visual.hideChat")} title={t("visual.hideChat")} onClick={toggleChat} className={`${button("ghost", "icon")} max-lg:hidden`}>
              <PanelLeftClose />
            </button>
            {preview && (
              <a href={viewSiteUrl(api, path)} target="_blank" rel="noreferrer" aria-label={t("visual.openPreview")} title={t("visual.openPreview")} className={button("ghost", "icon")}>
                <ExternalLink />
              </a>
            )}
            {canEdit && ai && (
              <>
                <button type="button" aria-label={t("visual.newChat")} title={t("visual.newChat")} disabled={locked} onClick={newChat} className={button("ghost", "icon")}>
                  <SquarePen />
                </button>
                <button type="button" aria-pressed={showHistory} onClick={() => setShowHistory(!showHistory)} className={button(showHistory ? "outline" : "ghost", "sm")}>
                  <History /> {t("visual.history")}
                </button>
              </>
            )}
          </span>
        </div>

        {showHistory && (
          <div className="flex min-h-40 flex-1 flex-col overflow-y-auto p-2">
            {!chats.length && <p className="text-muted-foreground p-2 text-sm">{t("visual.noChats")}</p>}
            {chats.map((c) => (
              <div key={c.id} className={`group flex items-center gap-1 rounded-lg ${c.id === chatId ? "bg-muted" : "hover:bg-muted/60"}`}>
                <button type="button" disabled={locked && c.id !== chatId} onClick={() => openChat(c)} className="grid min-w-0 flex-1 gap-0.5 px-2 py-2 text-left">
                  <span className="truncate text-sm">{c.title}</span>
                  <span className="text-muted-foreground text-xs">
                    {timeAgo(new Date(c.at), document.documentElement.lang || "en")} · {t("visual.chatApplied", { n: c.messages.filter((m) => m.role === "assistant" && m.state === "applied").length })}
                  </span>
                </button>
                <button type="button" aria-label={t("visual.deleteChat", { title: c.title })} disabled={locked && c.id === chatId} onClick={() => deleteChat(c.id)} className="text-muted-foreground hover:text-destructive p-2 opacity-0 group-hover:opacity-100 focus:opacity-100">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div ref={log} className={`${showHistory ? "hidden" : "flex"} relative min-h-40 flex-1 flex-col gap-3 overflow-y-auto p-4`}>
          {!messages.length && (
            <div className="text-muted-foreground grid min-w-0 grid-cols-1 gap-2 text-sm">
              <p>{canEdit ? t("visual.introEdit") : t("visual.introView")}</p>
              {canEdit && !ai && <p className="text-xs">{t("visual.aiOff")}</p>}
            </div>
          )}
          {messages.map((m, i) =>
            m.role === "assistant" && m.hidden ? null : m.role === "user" ? (
              <div key={i} className="bg-muted ml-8 grid min-w-0 grid-cols-1 gap-1.5 rounded-xl px-3 py-2 text-sm">
                <p className="whitespace-pre-wrap wrap-anywhere">{m.text}</p>
                {!!m.images && (
                  <span className="text-muted-foreground text-xs">
                    <ImagePlus className="mr-1 inline size-3" />
                    {t("visual.images", { n: m.images })}
                  </span>
                )}
                {m.picks.map((p, j) => (
                  <span key={j} className="text-muted-foreground truncate text-xs">
                    <MousePointerClick className="mr-1 inline size-3" />
                    {p}
                  </span>
                ))}
              </div>
            ) : (
              <div key={i} className={`grid min-w-0 grid-cols-1 gap-2 rounded-xl border px-3 py-2 text-sm ${m.error ? "border-destructive/40" : ""}`}>
                {m.run && <RunView run={m.run} />}
                {m.text && <p className={`whitespace-pre-line wrap-anywhere ${m.error ? "text-destructive" : ""}`}>{m.text}</p>}
                {m.ask && <ClarifyingQuestions questions={m.ask} busy={locked} onSubmit={(a) => answer(m, a)} onDismiss={closeCards} />}
                {m.calls && <ConfirmCard calls={m.calls} state={m.callState ?? "declined"} links={m.links} disabled={locked} onConfirm={() => void confirmCalls(i, m)} onDecline={() => declineCalls(i, m)} />}
                {m.proposal?.files.map((f) => (
                  <details key={f.path} open={Boolean(f.sha) && !f.binary} className="rounded-lg border text-xs">
                    <summary className="cursor-pointer px-2 py-1.5 font-mono break-all">
                      {f.path} <span className="text-muted-foreground">· {f.binary ? t("visual.newImage") : f.sha ? t("visual.editCount", { n: f.edits.length }) : t("visual.newFile")}</span>
                    </summary>
                    <div className="grid min-w-0 grid-cols-1 gap-1 border-t p-2">
                      {f.edits.map((e, j) => (
                        <div key={j} className="grid min-w-0 grid-cols-1 gap-0.5 font-mono text-[11px] leading-snug">
                          {e.search && <pre className="overflow-x-auto rounded bg-red-500/10 p-1.5 whitespace-pre-wrap text-red-600 line-through dark:text-red-400">{e.search}</pre>}
                          <pre className="overflow-x-auto rounded bg-green-500/10 p-1.5 whitespace-pre-wrap text-green-700 dark:text-green-400">{e.replace || t("visual.removed")}</pre>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
                {m.admin && studio && (
                  <button type="button" className={`${button("outline", "sm")} justify-self-start`} onClick={() => openAdmin(m.admin)}>
                    <LayoutDashboard /> {t("visual.openInAdmin")}
                  </button>
                )}
                {!!m.proposal?.errors.length && <p className="wrap-anywhere text-xs text-amber-600 dark:text-amber-400">{t("visual.skipped", { errors: m.proposal.errors.join("; ") })}</p>}
                {m.state === "pending" || m.state === "applying" ? (
                  <div className="flex gap-2">
                    <button type="button" className={button("primary", "sm")} disabled={m.state === "applying"} onClick={() => apply(i)}>
                      {m.state === "applying" ? <Loader2 className="animate-spin" /> : null} {t("visual.apply")}
                    </button>
                    <button type="button" className={button("outline", "sm")} disabled={m.state === "applying"} onClick={() => discard(i)}>
                      {t("visual.discard")}
                    </button>
                  </div>
                ) : m.state ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground flex-1 text-xs">
                      {m.review && m.state === "applied" ? (
                        <>
                          {t("visual.sentForReview").split("{link}")[0]}
                          <a href={m.review.url} target="_blank" rel="noreferrer" className="underline">#{m.review.number}</a>
                          {t("visual.sentForReview").split("{link}")[1]}
                        </>
                      ) : t(`visual.state.${m.state}` as Key)}
                    </span>
                    {m.state === "staged" && canEdit && (
                      <button type="button" className={button("primary", "sm")} disabled={publishing} onClick={publish}>
                        {publishing ? <Loader2 className="animate-spin" /> : null} {t("visual.publish")} ({publishCount})
                      </button>
                    )}
                    {m.state === "staged" && canEdit && (
                      <button type="button" className={button("outline", "sm")} disabled={publishing} onClick={() => discard(i)}>
                        {t("visual.discard")}
                      </button>
                    )}
                    {((m.state === "staged") || (m.undo && (m.state === "applied" || m.state === "undoing"))) && canEdit && (
                      <button type="button" className={button("outline", "sm")} disabled={m.state === "undoing" || (m.state === "applied" && newerChange(i))} title={m.state === "applied" && newerChange(i) ? t("visual.undoNewerFirst") : undefined} onClick={() => undo(i)}>
                        {m.state === "undoing" ? <Loader2 className="animate-spin" /> : <Undo2 />} {t("visual.undo")}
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
              {isSpeedRun && (
                <button type="button" className={`${button("ghost", "sm")} mt-1.5 justify-self-start`} onClick={() => ((stopped.current = true), setStopping(true))} disabled={stopping}>
                  <X /> {t(stopping ? "cmd.stopping" : "cmd.stop")}
                </button>
              )}
            </div>
          )}
        </div>

        {edits.length > 0 && (
          <div className="grid min-w-0 grid-cols-1 gap-1.5 border-t px-4 py-3">
            <div className="flex items-center justify-between">
              <span className={sectionLabel}>{t("visual.textEdits", { n: edits.length })}</span>
              <button type="button" className="text-muted-foreground hover:text-foreground text-xs" onClick={discardEdits}>{t("visual.discardAll")}</button>
            </div>
            <ul className="grid min-w-0 grid-cols-1 max-h-36 gap-1 overflow-y-auto text-xs">
              {edits.map((e, i) => (
                <li key={i} className="grid min-w-0 grid-cols-1 gap-0.5 rounded-md border px-2 py-1">
                  <span className="text-muted-foreground truncate line-through">{e.from}</span>
                  <span className="truncate">{e.to || <em className="text-muted-foreground">{t("visual.deleted")}</em>}</span>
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
                  <span className="font-medium">{t("visual.selected", { n: picks.length, max: MAX_PICKS })}</span>
                  <span className="flex gap-3">
                    {picks.length === 1 && imageIn(picks[0].el) && (
                      <button type="button" className="inline-flex items-center gap-1 hover:underline" onClick={() => chooseImage(imageIn(picks[0].el)!)}>
                        <ImageUp className="size-3.5" /> {t("visual.replaceImage")}
                      </button>
                    )}
                    <button type="button" className="text-destructive hover:underline disabled:opacity-50" disabled={locked} onClick={() => send(t("visual.removeSelected"))}>
                      {t("visual.delete")}
                    </button>
                    <button type="button" className="text-muted-foreground hover:text-foreground" onClick={clearPicks}>{t("visual.clearAll")}</button>
                  </span>
                </div>
                {picks.map((p) => (
                  <div key={p.id} className="flex items-center gap-2 rounded-lg border border-violet-500/40 bg-violet-500/10 px-2 py-1.5 text-xs">
                    <MousePointerClick className="size-3.5 shrink-0 text-violet-500" />
                    <span className="min-w-0 flex-1 truncate">{p.label}</span>
                    <span title={t("visual.positionHint")} className="shrink-0">
                      <Select
                        aria-label={t("visual.position")}
                        size="sm"
                        className="w-32"
                        value={p.position}
                        options={[
                          { value: "", label: t("visual.change") },
                          { value: "before", label: t("visual.addBefore") },
                          { value: "after", label: t("visual.addAfter") },
                        ]}
                        onChange={(v) => setPicks((all) => all.map((q) => (q.id === p.id ? { ...q, position: v === "before" || v === "after" ? v : "" } : q)))}
                      />
                    </span>
                    <button type="button" aria-label={t("visual.unselect")} onClick={() => togglePick(p.el)} className="text-muted-foreground hover:text-foreground">
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {comps.map((c) => (
              <div key={c} className="flex items-center gap-2 rounded-lg border border-orange-500/40 bg-orange-500/10 px-2 py-1.5 text-xs">
                <Boxes className="size-3.5 shrink-0 text-orange-500" />
                <span className="min-w-0 flex-1 truncate" title={c}>{c.split("/").pop()!.replace(/\.astro$/, "")}</span>
                <button type="button" aria-label={t("visual.removeAttachment", { name: c })} onClick={() => setComps(comps.filter((x) => x !== c))} className="text-muted-foreground hover:text-foreground">
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {attachments.map((a, i) => (
                  <span key={i} className="relative">
                    <img src={a.data} alt={a.name} title={a.name} className="size-14 rounded-md border object-cover" />
                    <button
                      type="button"
                      aria-label={t("visual.removeAttachment", { name: a.name })}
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
            {!chosen && (
              <Suggestions
                api={api}
                page={path}
                asked={messages.flatMap((m) => (m.role === "user" ? [m.text] : []))}
                picked={picks.map((p) => p.label)}
                outline={() => [...(doc()?.querySelectorAll("h1, h2, h3") ?? [])].map((h) => h.textContent ?? "").slice(0, 40)}
                busy={locked}
                ready={!loading}
                onPick={(text) => void send(text)}
              />
            )}
            {translateToggle}
            <form className="relative" onSubmit={(e) => (e.preventDefault(), send())}>
              {chosen && <CommandList id="editor-commands" list={offered} active={offered.indexOf(chosen)} onActive={setCommandAt} onPick={(c) => type(`/${c.id} `)} />}
              <textarea
                aria-label={t("visual.prompt")}
                placeholder={picks.length ? t("visual.prompt") : `${t("visual.promptEmpty")} ${t("cmd.hint")}`}
                rows={3}
                value={prompt}
                onChange={(e) => type(e.target.value)}
                onKeyDown={(e) => {
                  if (chosen && !e.nativeEvent.isComposing) {
                    const move = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
                    if (move) return e.preventDefault(), setCommandAt((commandAt + move + offered.length) % offered.length);
                    if (e.key === "Escape") return e.preventDefault(), setCommandsClosed(true);
                    if (e.key === "Tab") return e.preventDefault(), type(`/${chosen.id} `);
                    if (e.key === "Enter" && !e.shiftKey && !locked) return e.preventDefault(), void send(undefined, `/${chosen.id}`);
                  }
                  if (e.key === "Enter" && !e.shiftKey) e.preventDefault(), void send();
                }}
                role="combobox"
                aria-expanded={!!chosen}
                aria-controls="editor-commands"
                aria-activedescendant={chosen ? `editor-commands-${offered.indexOf(chosen)}` : undefined}
                aria-autocomplete="list"
                className={`${inputClass} resize-none py-2 pr-22`}
              />
              <button
                type="button"
                aria-label={t("visual.addMedia")}
                title={t("visual.addMedia")}
                disabled={busy || attachments.length >= MAX_ATTACHMENTS}
                onClick={() => fileInput.current?.click()}
                className={`${button("ghost", "icon")} absolute right-12 bottom-2`}
              >
                <ImagePlus />
              </button>
              <button type="submit" aria-label={t("visual.send")} disabled={locked || !prompt.trim()} className={`${button("primary", "icon")} absolute right-2 bottom-2`}>
                <ArrowUp />
              </button>
            </form>
          </div>
        )}
      </section>

      {/* Preview */}
      <section className="bg-muted/30 flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          {chatHidden && (
            <button type="button" aria-label={t("visual.showChat")} title={t("visual.showChat")} onClick={toggleChat} className={`${button("ghost", "icon")} max-lg:hidden`}>
              <PanelLeftOpen />
            </button>
          )}
          <div className="flex rounded-lg border p-0.5" role="group" aria-label={t("visual.view")}>
            {(
              [
                ["preview", Eye, "visual.preview"],
                ...(studio && adminUrl ? [["admin", LayoutDashboard, "visual.admin"] as const] : []),
                ["code", Code2, "visual.code"],
              ] as const
            ).map(([v, Icon, label]) => (
              <button key={v} type="button" aria-label={t(label)} title={t(label)} aria-pressed={view === v} onClick={() => selectView(v)} className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-sm ${view === v ? "bg-blue-500/10 text-blue-500" : "text-muted-foreground hover:text-foreground"}`}>
                <Icon className="size-4" />
                {v !== "code" && <span>{t(label)}</span>}
              </button>
            ))}
          </div>
          {view === "preview" && (
            <>
          <div className="flex rounded-lg border p-0.5" role="group" aria-label={t("visual.device")}>
            {DEVICES.map((d, i) => (
              <button key={d.name} type="button" aria-label={t(d.name)} title={t(d.name)} aria-pressed={device === i} onClick={() => (setDevice(i), viewStore.device.set(String(i)))} className={`rounded-md p-1.5 ${device === i ? "bg-muted" : "text-muted-foreground hover:text-foreground"}`}>
                <d.icon className="size-4" />
              </button>
            ))}
          </div>
          <button type="button" aria-label={t("visual.reload")} title={t("visual.reload")} className={button("ghost", "icon")} onClick={reload}>
            <RotateCw />
          </button>
          <button
            type="button"
            aria-pressed={instant}
            title={t("visual.instantHint")}
            onClick={() => setInstant(!instant)}
            className={button(instant ? "primary" : "outline", "sm")}
          >
            <Zap /> {t("visual.instant")}
          </button>
          <form className="min-w-40 flex-1" onSubmit={(e) => (e.preventDefault(), go(address))}>
            <input aria-label={t("visual.page")} list="gitupcms-routes" className={`${inputClass} h-8`} value={address} onChange={(e) => setAddress(e.target.value)} onBlur={() => address !== path && go(address)} />
            <datalist id="gitupcms-routes">{routes.map((r) => <option key={r} value={r} />)}</datalist>
          </form>
            </>
          )}
          {canEdit && view !== "admin" && (
            <>
              <button type="button" aria-pressed={mode === "edit"} onClick={() => setMode(mode === "edit" ? "browse" : "edit")} className={button(mode === "edit" ? "primary" : "outline", "sm")}>
                <Pencil /> {t("visual.editContent")}
              </button>
              {ai && (
                <button type="button" aria-pressed={mode === "select"} onClick={() => setMode(mode === "select" ? "browse" : "select")} className={button(mode === "select" ? "primary" : "outline", "sm")}>
                  <MousePointerClick /> {t("visual.selecting")} {picks.length > 0 && <span className="rounded-full bg-black/20 px-1.5 tabular-nums">{picks.length}</span>}
                </button>
              )}
              <button type="button" aria-pressed={components} onClick={() => panel(components ? null : "components")} className={button(components ? "primary" : "outline", "sm")}>
                <Blocks /> {t("visual.components")}
              </button>
              <button type="button" aria-pressed={layers} onClick={() => panel(layers ? null : "layers")} className={button(layers ? "primary" : "outline", "sm")}>
                <Layers /> {t("visual.layers")}
              </button>
              {(mode === "edit" || edits.length > 0) && translateToggle}
            </>
          )}
          {canEdit && (
            <>
              <button type="button" disabled={!publishCount || publishing} onClick={publish} className={button("primary", "sm")}>
                {publishing ? <Loader2 className="animate-spin" /> : null} {t("visual.publish")} ({publishCount})
              </button>
              {deploy && <DeployButton api={api} path={path} startRef={startDeploy} deployedUrl={deployed} onDeployed={(url) => setDeployed(url)} onDone={(text, error) => say({ role: "assistant", text, error })} />}
            </>
          )}
          {view === "preview" && (
            <button type="button" aria-pressed={feedback} onClick={() => panel(feedback ? null : "feedback")} className={button(feedback ? "primary" : "outline", "sm")}>
              <MessageSquareDot /> {t("nav.feedback")}
            </button>
          )}
          {canAdmin && view !== "admin" && (
            <button type="button" aria-label={t("visual.previewSettings")} title={t("visual.previewSettings")} aria-expanded={settings} className={button("ghost", "icon")} onClick={() => setSettings(!settings)}>
              <Settings2 />
            </button>
          )}
        </div>

        {view === "code" && <CodeView api={api} files={files} path={codePath} onOpen={setCodePath} />}
        {settings && canAdmin && view === "preview" && <PreviewSettings api={api} value={preview} fallback={deployed} onSaved={(url) => (setPreview(url), setSettings(false), go(path))} />}

        {/* Hidden, not unmounted: picks and text edits live in the frame. */}
        {adminSrc && (
          <div className={`min-h-0 flex-1 p-3 ${view === "admin" ? "flex" : "hidden"}`}>
            <iframe ref={adminFrame} title={t("visual.adminFrame")} src={adminSrc} onLoad={onAdminLoad} className="bg-background h-full w-full rounded-lg border shadow-sm" />
          </div>
        )}
        <div className={`relative min-h-0 flex-1 justify-center overflow-auto p-3 ${view === "preview" ? "flex" : "hidden"}`}>
          {preview || localPreview || instant ? (
            <>
              {replace && (
                <Suspense fallback={null}>
                  <MediaPicker api={api} libraries={libraries} entryPath="src/pages/index.astro" onClose={() => setReplace(null)} onPick={(_, file) => file && pickImage({ file })} onUpload={(upload) => pickImage({ upload })} />
                </Suspense>
              )}
              {imageBusy && !choice && (
                <div className="bg-background absolute top-6 right-6 z-10 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm shadow-lg">
                  <Loader2 className="size-4 animate-spin" /> {t("visual.replacing")}
                </div>
              )}
              {choice && (
                <form
                  className="bg-background absolute top-6 right-6 z-10 grid w-80 gap-2 rounded-xl border p-3 text-sm shadow-lg"
                  aria-label={t("visual.whereReplace")}
                  onSubmit={(e) => (e.preventDefault(), sendImage({ ...choice.payload, in: choice.picked }))}
                >
                  <p className="font-medium">{t("visual.namedInMany", { name: choice.name })}</p>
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
                        <span className="text-muted-foreground"> · {c.count === 1 ? t("visual.onePlace") : t("visual.places", { n: c.count })}{c.file.startsWith("src/pages/") ? "" : ` ${t("visual.shared")}`}</span>
                      </span>
                    </label>
                  ))}
                  <div className="flex justify-end gap-2">
                    <button type="button" className={button("outline", "sm")} onClick={() => (setChoice(null), reload())}>
                      {t("common.cancel")}
                    </button>
                    <button type="submit" className={button("primary", "sm")} disabled={!choice.picked.length || imageBusy}>
                      {imageBusy ? <Loader2 className="animate-spin" /> : null} {t("visual.replace")}
                    </button>
                  </div>
                </form>
              )}
              {instant && instantError && (
                <div role="alert" className="bg-background absolute top-6 left-6 z-10 grid max-w-md gap-2 rounded-xl border p-3 text-sm shadow-lg">
                  <p className="font-medium">{t("visual.instantFailed")}</p>
                  <p className="text-muted-foreground max-h-40 overflow-auto text-xs wrap-anywhere whitespace-pre-wrap">{instantError}</p>
                  {(preview || localPreview) && (
                    <button type="button" className={`${button("outline", "sm")} justify-self-start`} onClick={() => setInstant(false)}>
                      {t("visual.usePreviewServer")}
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
                  title={t("visual.sitePreview")}
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
                  src={`${api}/visual/frame?path=${encodeURIComponent(src.path)}`}
                  onLoad={onLiveLoad}
                  className={`bg-background h-full rounded-lg border shadow-sm transition-[width] ${snapshot ? "invisible absolute inset-0" : ""}`}
                  style={{ width: width ? `${width}px` : "100%", maxWidth: "100%" }}
                />
              )}
              {(!live || snapshot) && (
                <iframe
                  // A reload (and Discard all) gets a fresh frame: the same HTML in srcDoc would keep the edited DOM.
                  key={`${instant ? "instant" : live ? "snapshot" : "preview"}-${src.key}`}
                  ref={frame}
                  title={live ? t("visual.sitePreviewCopy") : t("visual.sitePreview")}
                  sandbox="allow-same-origin"
                  {...(instant || live ? { srcDoc: (instant ? instantDoc : snapshot) ?? "" } : { src: `${api}/visual/preview?path=${encodeURIComponent(src.path)}` })}
                  onLoad={onLoad}
                  className="bg-background h-full rounded-lg border shadow-sm transition-[width]"
                  style={{ width: width ? `${width}px` : "100%", maxWidth: "100%" }}
                />
              )}
              {player && frame.current && !(live && !snapshot) && <EmbedPlayer key={player.src} frame={frame.current} el={player} src={playerUrl(player.src)} onClose={() => setPlayer(null)} />}
              {loading && (
                <div className="text-muted-foreground absolute inset-0 grid place-items-center text-sm">
                  <Loader2 className="size-5 animate-spin" />
                </div>
              )}
            </>
          ) : (
            <p className="text-muted-foreground self-center text-sm">{canAdmin ? t("visual.setPreview") : t("visual.adminPreview")}</p>
          )}
        </div>
      </section>
    </div>
  );
}

function PreviewSettings({ api, value, fallback, onSaved }: { api: string; value: string | null; fallback?: string | null; onSaved: (url: string | null) => void }) {
  const [url, setUrl] = useState(value ?? fallback ?? "");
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
      <label htmlFor="preview-url" className="text-sm font-medium">{t("visual.previewUrl")}</label>
      <p className="text-muted-foreground text-xs">
        {t("visual.previewUrlHelp").split("{code}")[0]}<code>astro dev</code>{t("visual.previewUrlHelp").split("{code}")[1]}
      </p>
      <div className="flex gap-2">
        <input id="preview-url" className={`${inputClass} h-9`} placeholder="https://www.example.com" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="submit" className={button("primary")}>{t("visual.save")}</button>
        {value && (
          <button type="button" className={button("outline")} onClick={() => save(null)} title={t("visual.resetHint")}>
            <Trash2 /> {t("visual.reset")}
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-destructive text-xs">{error}</p>}
    </form>
  );
}
