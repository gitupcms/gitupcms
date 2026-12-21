/** Editor.js tools and texts shared by the admin body field and the live-site edit bar (browser only). */
import Header from "@editorjs/header";
import InlineCode from "@editorjs/inline-code";
import List from "@editorjs/list";
import Quote from "@editorjs/quote";
import CodeTool from "@editorjs/code";
import ImageTool from "@editorjs/image";
import Table from "@editorjs/table";
import { BUTTON_STYLE, buttonLink, PALETTE } from "./editorjs.ts";
import type { Key } from "./i18n";

type T = (key: Key) => string;
type Options = {
  t: T;
  /** Stages an image for the site's media folder; returns the URL the Markdown should use. */
  upload: (file: File) => Promise<string>;
  /** Address to show an image at while editing (private repos, files not deployed yet). */
  preview: (url: string) => string;
};

/** A small copy of an image, to show it until the site is built with the real one. Falls back to the file itself. */
export const previewOf = async (dataUrl: string) => {
  if (dataUrl.length < 60_000) return dataUrl;
  try {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const scale = Math.min(1, 900 / image.naturalWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.7);
  } catch {
    return dataUrl;
  }
};

export const fileToDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const COLORS = Object.keys(PALETTE);

const UNSET = "#010203";

/**
 * Text color in the selection toolbar. Not editorjs-text-color-plugin: with Editor.js 2.31 it throws while the toolbar
 * is measured, overflows it, and is black on black in dark mode. The browser's own foreColor command splits and merges
 * colored text and keeps undo working.
 */
const colorTool = ({ t }: Options) =>
  class {
    static isInline = true;
    static get sanitize() {
      return { font: { color: true, style: true } };
    }
    private api: any;
    private range: Range | null = null;
    constructor({ api }: any) {
      this.api = api;
    }
    private apply(color: string | null) {
      if (!this.range) return;
      const selection = getSelection()!;
      selection.removeAllRanges();
      selection.addRange(this.range);
      document.execCommand("styleWithCSS", false, "false");
      document.execCommand("foreColor", false, color ?? UNSET);
      if (!color) {
        // There is no "remove color" command: mark the selection with a color nobody uses, then unwrap it.
        const range = selection.getRangeAt(0);
        const node = range.commonAncestorContainer;
        const root = (node instanceof Element ? node : node.parentElement)?.closest('[contenteditable="true"]');
        root?.querySelectorAll(`font[color="${UNSET}"]`).forEach((font) => font.replaceWith(...font.childNodes));
      }
      this.range = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    }
    render() {
      const panel = document.createElement("div");
      panel.className = "gitupcms-colors";
      const swatch = (color: string | null) => {
        const button = document.createElement("button");
        button.type = "button";
        const label = color ?? t("editbar.tool.colorNone");
        button.title = label;
        button.setAttribute("aria-label", label);
        if (color) button.style.background = color;
        else button.textContent = "×";
        button.addEventListener("mousedown", (event) => event.preventDefault());
        button.addEventListener("click", () => {
          this.apply(color);
          this.api.inlineToolbar.close();
        });
        return button;
      };
      const custom = document.createElement("input");
      custom.type = "color";
      custom.title = t("editbar.tool.colorCustom");
      custom.setAttribute("aria-label", custom.title);
      custom.addEventListener("change", () => this.apply(custom.value));
      panel.append(swatch(null), ...COLORS.map(swatch), custom);
      return {
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5 12 6l3.5 8.5M9.7 11.7h4.6"/><path d="M7 18.5h10" stroke="#dc2626" stroke-width="2.5"/></svg>',
        name: "color",
        children: {
          items: [{ type: "html", element: panel }],
          onOpen: () => {
            const selection = getSelection();
            this.range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
          },
        },
      };
    }
  };

/** Markdown has no stretched table, so that setting is left out. */
class MarkdownTable extends (Table as any) {
  constructor(options: any) {
    // The tool ignores its own withHeadings setting for a new table; Markdown tables have a heading row.
    super(options.data?.content?.length ? options : { ...options, data: { ...options.data, withHeadings: true } });
  }
  renderSettings() {
    return super.renderSettings().slice(0, 2);
  }
}

const imageTool = ({ t, preview }: Options) =>
  class extends (ImageTool as any) {
    constructor(options: any) {
      super(options);
      const self = this as any;
      const fill = self.ui.fillImage.bind(self.ui);
      self.ui.fillImage = (url: string) => {
        self.ui.nodes.imageEl?.remove();
        fill(preview(url));
      };
      const url = self.data.file?.url;
      if (url && self.ui.nodes.imageEl) self.ui.nodes.imageEl.src = preview(url);
    }
    uploadingFailed(error: unknown) {
      const self = this as any;
      self.api.notifier.show({ message: (error instanceof Error && error.message) || t("editbar.tool.uploadFailed"), style: "error" });
      self.ui.hidePreloader();
    }
  };

/**
 * Button block with editorjs-button's data ({ text, link }). Not that package: its build runs through eval(), which a
 * site's Content-Security-Policy blocks, and its error messages are Japanese only.
 */
const buttonTool = ({ t }: Options) =>
  class {
    static get toolbox() {
      return { title: "Button", icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="8" width="16" height="8" rx="2.5"/><path d="M9 12h6" stroke-linecap="round"/></svg>' };
    }
    private data: { text: string; link: string; style?: string; class?: string };
    private block: any;
    constructor({ data, block }: any) {
      this.data = { text: data?.text ?? "", link: data?.link ?? "", ...(data?.style ? { style: data.style } : {}), ...(data?.class ? { class: data.class } : {}) };
      this.block = block;
    }
    render() {
      const root = document.createElement("div");
      root.className = "gitupcms-button-tool";
      const view = document.createElement("span");
      view.setAttribute("style", this.data.style ?? BUTTON_STYLE);
      const show = () => (view.textContent = this.data.text || t("editbar.tool.buttonText"));
      const input = (key: "text" | "link", label: string) => {
        const el = document.createElement("input");
        el.type = "text";
        el.className = "cdx-input";
        el.value = this.data[key];
        el.placeholder = label;
        el.setAttribute("aria-label", label);
        el.addEventListener("input", () => {
          this.data[key] = el.value;
          el.setAttribute("aria-invalid", String(key === "link" && !!el.value.trim() && !buttonLink(el.value)));
          show();
          this.block?.dispatchChange?.();
        });
        // Editor.js reads "/" and Enter as its own shortcuts, also inside a block's inputs.
        el.addEventListener("keydown", (event) => event.key !== "Tab" && event.stopPropagation());
        return el;
      };
      show();
      root.append(view, input("text", t("editbar.tool.buttonText")), input("link", t("editbar.tool.buttonLink")));
      return root;
    }
    save() {
      return { ...this.data };
    }
    validate(data: any) {
      return Boolean(data.text.trim() && buttonLink(data.link));
    }
  };

/** Styles the tools need on top of their own. */
export const TOOLS_CSS = `
.gitupcms-button-tool { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 8px 0; }
.gitupcms-button-tool > span { grid-column: 1 / -1; justify-self: start; }
.gitupcms-button-tool > input { min-width: 0; width: 100%; box-sizing: border-box; font-size: 14px; line-height: 1.4; color: inherit; background: transparent; }
.gitupcms-button-tool > input[aria-invalid="true"] { border-color: #dc2626; }
.codex-editor .tc-wrap { --color-background: rgb(128 128 128 / .12); --color-border: rgb(128 128 128 / .35); }
.codex-editor .tc-popover { color: #1d202b; }
.gitupcms-colors { display: grid; grid-template-columns: repeat(7, 20px); gap: 6px; padding: 4px 5px; }
.gitupcms-colors > * { width: 20px; height: 20px; padding: 0; border: 1px solid rgb(128 128 128 / .5); border-radius: 50%; background: none; color: inherit; font: 16px/1 sans-serif; cursor: pointer; overflow: hidden; }
.gitupcms-colors > :focus-visible { outline: 2px solid #388ae5; outline-offset: 1px; }
.gitupcms-colors > input::-webkit-color-swatch-wrapper { padding: 0; background: conic-gradient(red, yellow, lime, aqua, blue, magenta, red); }
.gitupcms-colors > input::-webkit-color-swatch { border: 0; opacity: 0; }
@media (max-width: 480px) { .gitupcms-button-tool { grid-template-columns: 1fr; } }
`;

export const editorTools = (options: Options) => ({
  header: { class: Header, inlineToolbar: true, config: { levels: [1, 2, 3, 4, 5, 6], defaultLevel: 2 } },
  list: { class: List, inlineToolbar: true, config: { defaultStyle: "unordered" } },
  image: {
    class: imageTool(options),
    config: {
      types: "image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml",
      features: { border: false, background: false, stretch: false },
      captionPlaceholder: "Caption",
      uploader: {
        uploadByFile: async (file: File) => ({ success: 1, file: { url: await options.upload(file) } }),
        uploadByUrl: async (url: string) => ({ success: 1, file: { url } }),
      },
    },
  },
  table: { class: MarkdownTable, inlineToolbar: true, config: { rows: 3, cols: 3 } },
  button: { class: buttonTool(options) },
  quote: { class: Quote, inlineToolbar: true },
  code: { class: CodeTool },
  color: { class: colorTool(options) },
  inlineCode: { class: InlineCode },
});

export const editorTexts = (t: T) => ({
  messages: {
    ui: {
      blockTunes: { toggler: { "Click to tune": t("editbar.tool.tune"), "or drag to move": t("editbar.tool.drag") } },
      inlineToolbar: { converter: { "Convert to": t("editbar.tool.convert") } },
      toolbar: { toolbox: { Add: t("editbar.tool.add") } },
      popover: { Filter: t("editbar.tool.filter"), "Nothing found": t("editbar.tool.nothing"), "Convert to": t("editbar.tool.convert") },
    },
    toolNames: {
      Text: t("editbar.tool.text"),
      Heading: t("editbar.tool.heading"),
      "Unordered List": t("editbar.tool.unordered"),
      "Ordered List": t("editbar.tool.ordered"),
      Checklist: t("editbar.tool.checklist"),
      Image: t("editbar.tool.image"),
      Table: t("editbar.tool.table"),
      Button: t("editbar.tool.button"),
      Quote: t("editbar.tool.quote"),
      Code: t("editbar.tool.code"),
      Bold: t("editbar.tool.bold"),
      Italic: t("editbar.tool.italic"),
      Link: t("editbar.tool.link"),
      Color: t("editbar.tool.color"),
      InlineCode: t("editbar.tool.code"),
    },
    tools: {
      link: { "Add a link": t("editbar.tool.link") },
      image: { "Select an Image": t("editbar.tool.selectImage"), Caption: t("editbar.tool.caption") },
      table: {
        "Add column to left": t("editbar.tool.colLeft"),
        "Add column to right": t("editbar.tool.colRight"),
        "Delete column": t("editbar.tool.colDelete"),
        "Add row above": t("editbar.tool.rowAbove"),
        "Add row below": t("editbar.tool.rowBelow"),
        "Delete row": t("editbar.tool.rowDelete"),
        "With headings": t("editbar.tool.withHeadings"),
        "Without headings": t("editbar.tool.withoutHeadings"),
        Heading: t("editbar.tool.heading"),
      },
    },
    blockTunes: {
      delete: { Delete: t("editbar.tool.delete"), "Click to delete": t("editbar.tool.deleteConfirm") },
      moveUp: { "Move up": t("editbar.tool.moveUp") },
      moveDown: { "Move down": t("editbar.tool.moveDown") },
    },
  },
});
