import EditorJS from "@editorjs/editorjs";
import Header from "@editorjs/header";
import InlineCode from "@editorjs/inline-code";
import List from "@editorjs/list";
import Quote from "@editorjs/quote";
import CodeTool from "@editorjs/code";
import { blocksToMarkdown, canEditVisually, markdownToBlocks, type OutputBlock } from "../lib/editorjs.ts";
import { splitFrontmatter } from "./state.ts";

type PendingFile = { path: string; sha: string | null; content: string };
type Ctx = {
  api: string;
  token: string;
  t: (key: string) => string;
  pending: {
    file(path: string): PendingFile | null;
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
[data-gitupcms-body] .ce-toolbar__actions { right: 0; }
[data-gitupcms-body] .inline-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
`;

/** Edits a blog post body with Editor.js while Edit is on; the body element's classes stay for the site typography. */
export const initBody = (ctx: Ctx) => {
  let runId = 0;
  let current: (() => void) | null = null;
  let notice = false;

  const ensureStyle = () => {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLE;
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

  const start = async () => {
    const id = ++runId;
    const el = document.querySelector<HTMLElement>("[data-gitupcms-body]");
    const path = el?.getAttribute("data-gitupcms-body");
    if (!el || !path) return;
    ensureStyle();
    const preexisting = ctx.pending.file(path);
    setNotice("editbar.loadingBody");

    let serverOk = false;
    let serverContent: string | null = null;
    let serverSha: string | null = null;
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
        serverSha = typeof data.sha === "string" ? data.sha : null;
      }
    } catch {}
    if (id !== runId) return;

    const base = preexisting ? preexisting.content : serverOk ? serverContent : null;
    const sha = preexisting ? preexisting.sha : serverSha;
    if (base === null) {
      setNotice("editbar.error");
      return;
    }
    const { head, body } = splitFrontmatter(base);
    const originalBody = serverOk && serverContent !== null ? splitFrontmatter(serverContent).body : null;
    if (!canEditVisually(body)) {
      setNotice("editbar.bodyUnsupported");
      return;
    }
    setNotice(null);

    const originalHTML = el.innerHTML;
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
      el.innerHTML = originalHTML;
    };
    current = cleanup;

    try {
      const blocks = markdownToBlocks(body);
      el.innerHTML = "";
      const Editor: any = EditorJS;
      const instance = new Editor({
        holder: el,
        data: { blocks },
        inlineToolbar: true,
        tools: {
          header: { class: Header, inlineToolbar: true, config: { levels: [1, 2, 3, 4, 5, 6], defaultLevel: 2 } },
          list: { class: List, inlineToolbar: true, config: { defaultStyle: "unordered" } },
          quote: { class: Quote, inlineToolbar: true },
          code: { class: CodeTool },
          inlineCode: { class: InlineCode },
        },
        onChange: async () => {
          if (destroyed || !editor) return;
          try {
            const saved = await editor.save();
            const markdown = blocksToMarkdown(saved.blocks as OutputBlock[]);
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
  };

  window.addEventListener("gitupcms:edit-mode", (event) => {
    const on = Boolean((event as CustomEvent).detail?.on);
    if (on) void start();
    else stop();
  });
};
