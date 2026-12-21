import EditorJS from "@editorjs/editorjs";
import { blocksToMarkdown, canEditVisually, markdownToBlocks, type OutputBlock } from "../lib/editorjs.ts";
import { editorTexts, editorTools, fileToDataUrl, previewOf, TOOLS_CSS } from "../lib/editorjs-tools.ts";
import { acceptContainer, blockTexts, commonAncestor, normalizeText, splitFrontmatter, type PendingImage } from "./state.ts";

type PendingFile = { path: string; sha: string | null; content: string };
type Ctx = {
  api: string;
  token: string;
  t: (key: string) => string;
  pending: {
    file(path: string): PendingFile | null;
    addImage(image: PendingImage): void;
    images(): PendingImage[];
    syncBody(file: { path: string; sha: string | null; head: string | null; body: string; originalBody: string | null }): number;
  };
  setMessage(text: string): void;
};

type EditorInstance = { save: () => Promise<{ blocks: OutputBlock[] }>; destroy: () => void };

const STYLE_ID = "gitupcms-body-style";
const STYLE = `
[data-gitupcms-body] .codex-editor { position: relative; z-index: 1; }
[data-gitupcms-body] .ce-block__content,
[data-gitupcms-body] .ce-toolbar__content { max-width: none; }
[data-gitupcms-body] .ce-paragraph { line-height: inherit; }
[data-gitupcms-body] .cdx-block { padding: .25rem 0; }
[data-gitupcms-body] .cdx-list { padding-left: 1.5rem; }
[data-gitupcms-body] .cdx-quote { border-left: 2px solid currentColor; padding-left: 1rem; }
@media (min-width: 651px) {
  [data-gitupcms-body] .codex-editor .ce-toolbar__actions { right: 100%; }
  [data-gitupcms-body] .codex-editor .ce-toolbar__plus { left: 0; }
  [data-gitupcms-body] .codex-editor .ce-toolbox .ce-popover { left: 0; right: auto; }
  [data-gitupcms-body] .codex-editor .codex-editor__redactor { margin-right: 0; }
  [data-gitupcms-gutter] .codex-editor { margin-left: 58px; }
}
/* On phones the block menu is a bottom sheet: the bar would cover it. */
body:is(.ce-scroll-locked, .ce-scroll-locked--hard) ~ #gitupcms-edit-bar { display: none; }
[data-gitupcms-body] .inline-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
`;

const GUTTER = 58;

/** True when the "+" and drag buttons (and the "/" menu under them) fit left of the text without being cut off. */
const hasLeftGutter = (el: HTMLElement) => {
  let edge = 0;
  for (let p: HTMLElement | null = el; p && p !== document.body; p = p.parentElement) {
    if (getComputedStyle(p).overflowX !== "visible") edge = Math.max(edge, p.getBoundingClientRect().left);
  }
  return el.getBoundingClientRect().left - edge >= GUTTER;
};

/** Edits a blog post body with Editor.js while Edit is on; the body element's classes stay for the site typography. */
export const initBody = (ctx: Ctx) => {
  let runId = 0;
  let current: (() => void) | null = null;
  let claim: HTMLElement | null = null;
  let notice = false;

  const ensureStyle = () => {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLE + TOOLS_CSS;
    document.head.appendChild(style);
  };

  const setNotice = (key: string | null) => {
    if (key === null) {
      if (notice) {
        notice = false;
        ctx.setMessage("");
      }
      return;
    }
    notice = true;
    ctx.setMessage(ctx.t(key));
  };

  type Candidate = { el: HTMLElement; text: string };

  const collectCandidates = (): Candidate[] => {
    const root = document.querySelector("main") ?? document.querySelector("article") ?? document.body;
    if (!root) return [];
    const out: Candidate[] = [];
    for (const el of root.querySelectorAll<HTMLElement>("p, li, h2, h3, h4, blockquote, td, th")) {
      if (el.closest("#gitupcms-edit-bar")) continue;
      if (el.closest("header, nav, footer")) continue;
      if (el.closest("[data-gitupcms-body]")) continue;
      const text = normalizeText(el.textContent ?? "");
      if (text) out.push({ el, text });
    }
    return out;
  };

  const longestTexts = (items: Candidate[]) => {
    const seen = new Set<string>();
    const texts: string[] = [];
    for (const item of items) {
      if (item.text.length < 40 || seen.has(item.text)) continue;
      seen.add(item.text);
      texts.push(item.text);
    }
    return texts.sort((a, b) => b.length - a.length).slice(0, 6);
  };

  const textsForLocate = (candidates: Candidate[]) => {
    const paragraphs = longestTexts(candidates.filter((c) => c.el.tagName.toLowerCase() === "p"));
    return paragraphs.length >= 2 ? paragraphs : longestTexts(candidates);
  };

  // Direct children of the located container that render the Markdown body; the rest (scripts, comments widget) stays.
  const BODY_TAGS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "blockquote", "pre", "hr", "table", "figure"]);
  const bodyChildren = (container: HTMLElement, matched: HTMLElement[]) =>
    [...container.children].filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && (BODY_TAGS.has(child.tagName.toLowerCase()) || matched.some((m) => child.contains(m))),
    );

  const locate = async (): Promise<{ el: HTMLElement; parts: HTMLElement[]; path: string; content: string; sha: string | null; tailwind: boolean } | null> => {
    const candidates = collectCandidates();
    const texts = textsForLocate(candidates);
    if (!texts.length) return null;
    let data: any = null;
    try {
      const res = await fetch(ctx.api, {
        method: "POST",
        headers: { Authorization: `Bearer ${ctx.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "locate", page: location.pathname, texts }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error();
      data = json?.data;
    } catch {
      setNotice("editbar.error");
      return null;
    }
    if (!data || typeof data.path !== "string" || typeof data.content !== "string") return null;
    let blocks: ReturnType<typeof markdownToBlocks>;
    try {
      blocks = markdownToBlocks(splitFrontmatter(data.content).body);
    } catch {
      return null;
    }
    const blockList = blockTexts(blocks);
    if (!blockList.length) return null;
    const wanted = new Set(blockList);
    const matched = candidates.filter((c) => wanted.has(c.text)).map((c) => c.el);
    if (!matched.length) return null;
    const container = commonAncestor(matched);
    if (!container) return null;
    if (
      !acceptContainer({
        matched: matched.length,
        blocks: blockList.length,
        // innerText skips <script> (JSON-LD often sits inside the body wrapper); textContent would count it.
        containerTextLength: normalizeText(container.innerText ?? container.textContent ?? "").length,
        bodyTextLength: blockList.reduce((n, t) => n + t.length, 0),
        tag: container.tagName,
        hasH1: !!container.querySelector("h1"),
      })
    )
      return null;
    return { el: container, parts: bodyChildren(container, matched), path: data.path, content: data.content, sha: typeof data.sha === "string" ? data.sha : null, tailwind: data.tailwind === true };
  };

  /** Where an image is shown from while editing: uploads are on the site only after its next build. */
  const previews = new Map<string, string>();

  const upload = async (path: string, file: File) => {
    const data = await fileToDataUrl(file);
    const res = await fetch(ctx.api, {
      method: "POST",
      headers: { Authorization: `Bearer ${ctx.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "upload", path, name: file.name, data, taken: ctx.pending.images().map((i) => i.path) }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.data?.url) throw new Error(json?.error);
    const { url, blob, path: at } = json.data as { url: string; blob: string; path: string };
    previews.set(url, data);
    ctx.pending.addImage({ path: at, blob, url, preview: await previewOf(data) });
    return url;
  };

  const releaseClaim = () => {
    if (!claim) return;
    claim.removeAttribute("data-gitupcms-body");
    claim = null;
  };

  const start = async () => {
    const id = ++runId;
    let foundEl = document.querySelector<HTMLElement>("[data-gitupcms-body]");
    let foundPath = foundEl?.getAttribute("data-gitupcms-body") || null;
    let located: { content: string; sha: string | null; tailwind: boolean } | null = null;
    let parts: HTMLElement[] | null = null;

    if (!foundEl || !foundPath) {
      const found = await locate();
      if (id !== runId) return;
      if (!found) return;
      foundEl = found.el;
      foundPath = found.path;
      located = { content: found.content, sha: found.sha, tailwind: found.tailwind };
      parts = found.parts;
      claim = found.el;
      foundEl.setAttribute("data-gitupcms-body", foundPath);
    }
    if (!foundEl || !foundPath) return;
    const el = foundEl;
    const path = foundPath;
    ensureStyle();
    const preexisting = ctx.pending.file(path);
    setNotice("editbar.loadingBody");

    let serverOk = false;
    let serverContent: string | null = null;
    let serverSha: string | null = null;
    let tailwind = located?.tailwind ?? false;
    if (located) {
      serverOk = true;
      serverContent = located.content;
      serverSha = located.sha;
    } else {
      try {
        const res = await fetch(ctx.api, {
          method: "POST",
          headers: { Authorization: `Bearer ${ctx.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "read", path }),
        });
        const json = await res.json().catch(() => null);
        const data = json?.data;
        if (res.ok && data && typeof data.content === "string") {
          serverOk = true;
          serverContent = data.content;
          tailwind = data.tailwind === true;
          serverSha = typeof data.sha === "string" ? data.sha : null;
        }
      } catch {}
    }
    if (id !== runId) {
      releaseClaim();
      return;
    }

    const base = preexisting ? preexisting.content : serverOk ? serverContent : null;
    const sha = preexisting ? preexisting.sha : serverSha;
    if (base === null) {
      setNotice("editbar.error");
      releaseClaim();
      return;
    }
    const { head, body } = splitFrontmatter(base);
    const originalBody = serverOk && serverContent !== null ? splitFrontmatter(serverContent).body : null;
    if (!canEditVisually(body)) {
      setNotice("editbar.bodyUnsupported");
      releaseClaim();
      return;
    }
    setNotice(null);

    const claimed = claim;
    window.dispatchEvent(new CustomEvent("gitupcms:body-claimed", { detail: { el } }));
    const originalHTML = el.innerHTML;
    // Located body: Editor.js goes in a holder beside the hidden body elements, so other children keep working.
    const holder = parts?.length ? document.createElement("div") : null;
    const hidden = parts ?? [];
    let destroyed = false;
    let editor: EditorInstance | null = null;
    let last = body;

    const cleanup = () => {
      if (destroyed) return;
      destroyed = true;
      try {
        editor?.destroy();
      } catch {}
      editor = null;
      if (holder) {
        holder.remove();
        for (const part of hidden) part.style.removeProperty("display");
      } else el.innerHTML = originalHTML;
      el.removeAttribute("data-gitupcms-gutter");
      if (claimed) {
        claimed.removeAttribute("data-gitupcms-body");
        if (claim === claimed) claim = null;
      }
    };
    current = cleanup;

    try {
      const blocks = markdownToBlocks(body);
      // A relative image (../../assets/a.png) has another address on the built site: take it from the page's own images.
      const urls = blocks.filter((b) => b.type === "image").map((b) => b.data.file.url as string);
      const shown = (parts ?? [el]).flatMap((part) => (part instanceof HTMLImageElement ? [part] : [...part.querySelectorAll("img")]));
      for (const image of ctx.pending.images()) if (!previews.has(image.url)) previews.set(image.url, image.preview);
      if (urls.length === shown.length) urls.forEach((url, i) => previews.has(url) || previews.set(url, shown[i].currentSrc || shown[i].src));
      if (!hasLeftGutter(el)) el.setAttribute("data-gitupcms-gutter", "");
      if (holder) {
        hidden[0].before(holder);
        for (const part of hidden) part.style.setProperty("display", "none");
      } else el.innerHTML = "";
      const Editor: any = EditorJS;
      const instance = new Editor({
        holder: holder ?? el,
        data: { blocks },
        inlineToolbar: true,
        i18n: editorTexts(ctx.t),
        tools: editorTools({ t: ctx.t, upload: (file) => upload(path, file), preview: (url) => previews.get(url) ?? url }),
        onChange: async () => {
          if (destroyed || !editor) return;
          try {
            const saved = await editor.save();
            const markdown = blocksToMarkdown(saved.blocks as OutputBlock[], { tailwind });
            if (destroyed || markdown === last) return;
            last = markdown;
            ctx.pending.syncBody({ path, sha, head, body: markdown, originalBody });
          } catch {}
        },
      } as any);
      editor = instance as unknown as EditorInstance;
      if (destroyed) {
        try {
          editor.destroy();
        } catch {}
      }
    } catch {
      cleanup();
      current = null;
      setNotice("editbar.error");
    }
  };

  const stop = () => {
    runId++;
    setNotice(null);
    const cleanup = current;
    current = null;
    cleanup?.();
    releaseClaim();
  };

  window.addEventListener("gitupcms:edit-mode", (event) => {
    const on = Boolean((event as CustomEvent).detail?.on);
    if (on) void start();
    else stop();
  });
};
