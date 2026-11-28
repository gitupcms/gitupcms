import { useEffect, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { TRANSFORMERS } from "@lexical/markdown";
import { $createHeadingNode, $createQuoteNode, type HeadingTagType } from "@lexical/rich-text";
import { INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND } from "@lexical/list";
import { TOGGLE_LINK_COMMAND } from "@lexical/link";
import { $setBlocksType } from "@lexical/selection";
import {
  $createParagraphNode,
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
  type TextFormatType,
} from "lexical";
import { Bold, Code, Heading2, Heading3, Italic, Link, List, ListOrdered, Pilcrow, Quote, Redo2, Strikethrough, Undo2 } from "lucide-react";
import { NODES, canEditVisually, fromMarkdown, toMarkdown } from "./markdown";
import { t, type Key } from "@/lib/i18n-react";

// Blank lines are kept as empty paragraphs (so markdown round-trips), so blocks carry no margins of their own.
const theme = {
  paragraph: "min-h-7",
  heading: { h1: "text-3xl font-bold", h2: "text-2xl font-bold", h3: "text-xl font-semibold", h4: "text-lg font-semibold", h5: "font-semibold", h6: "font-semibold" },
  quote: "border-l-2 pl-4 text-muted-foreground italic",
  list: { ul: "list-disc pl-6", ol: "list-decimal pl-6", listitem: "", nested: { listitem: "list-none" } },
  link: "text-primary underline underline-offset-4",
  code: "block overflow-x-auto rounded-md bg-muted p-3 font-mono text-sm leading-6",
  text: { bold: "font-bold", italic: "italic", strikethrough: "line-through", underline: "underline", code: "rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]" },
};

const toolButton = "hover:bg-muted aria-pressed:bg-muted inline-flex size-8 items-center justify-center rounded-md text-muted-foreground aria-pressed:text-foreground hover:text-foreground";

type Props = { id: string; label: string; value: string; onChange: (value: string) => void };

/** Body field: Lexical rich text ("Editor") or raw markdown ("Source"), like Pages CMS. */
export default function MarkdownField({ id, label, value, onChange }: Props) {
  // Bodies the visual editor would rewrite (tables, HTML, MDX, escapes) open in Source.
  const [mode, setMode] = useState<"editor" | "source">(() => (canEditVisually(value) ? "editor" : "source"));
  const [lossy, setLossy] = useState(false);

  const switchTo = (next: "editor" | "source") => {
    if (next === mode) return;
    if (next === "editor") setLossy(!canEditVisually(value));
    setMode(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm leading-none font-medium">{label}</label>
        <div role="tablist" aria-label={t("editor.md.mode", { label })} className="bg-muted flex rounded-md p-0.5 text-xs">
          {(["editor", "source"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => switchTo(m)}
              className="text-muted-foreground aria-selected:bg-background aria-selected:text-foreground rounded px-2 py-0.5 aria-selected:shadow-xs"
            >
              {t(m === "editor" ? "editor.md.editor" : "editor.md.source")}
            </button>
          ))}
        </div>
      </div>
      {mode === "editor" && lossy && (
        <p role="note" className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          {t("editor.md.lossy")}
        </p>
      )}
      {mode === "editor" ? (
        <LexicalComposer initialConfig={{ namespace: id, nodes: NODES, theme, onError: (e: Error) => console.error(e), editorState: () => fromMarkdown(value ?? "") }}>
          <div className="dark:bg-input/30 border-input focus-within:border-ring focus-within:ring-ring/50 overflow-hidden rounded-lg border focus-within:ring-3">
            <Toolbar />
            <div className="relative">
              <RichTextPlugin
                contentEditable={<ContentEditable id={id} aria-label={label} className="min-h-80 px-4 py-3 text-sm leading-7 outline-none" />}
                placeholder={<div className="text-muted-foreground pointer-events-none absolute top-3 left-4 text-sm">{t("editor.md.placeholder")}</div>}
                ErrorBoundary={LexicalErrorBoundary}
              />
            </div>
          </div>
          <HistoryPlugin />
          <ListPlugin />
          <LinkPlugin />
          <MarkdownShortcutPlugin transformers={TRANSFORMERS} />
          {/* Only real edits write back, so opening an entry never rewrites its body. */}
          <OnChangePlugin ignoreSelectionChange onChange={(state) => state.read(() => onChange(toMarkdown()))} />
        </LexicalComposer>
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <CodeMirror
            id={id}
            value={value ?? ""}
            onChange={onChange}
            extensions={[markdown({ base: markdownLanguage, codeLanguages: languages })]}
            basicSetup={{ lineNumbers: false, foldGutter: false }}
            minHeight="320px"
            theme={document.documentElement.classList.contains("dark") ? "dark" : "light"}
            aria-label={label}
          />
        </div>
      )}
    </div>
  );
}

function Toolbar() {
  const [editor] = useLexicalComposerContext();
  const [formats, setFormats] = useState<Set<TextFormatType>>(new Set());

  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) =>
        editorState.read(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return;
          setFormats(new Set((["bold", "italic", "strikethrough", "code"] as const).filter((f) => selection.hasFormat(f))));
        }),
      ),
    [editor],
  );

  const setBlock = (create: () => any) =>
    editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) $setBlocksType(selection, create);
    });
  const heading = (tag: HeadingTagType) => () => setBlock(() => $createHeadingNode(tag));

  const format = (f: TextFormatType, key: Key, Icon: typeof Bold) => (
    <button type="button" className={toolButton} aria-label={t(key)} title={t(key)} aria-pressed={formats.has(f)} onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, f)}>
      <Icon className="size-4" />
    </button>
  );
  const action = (key: Key, Icon: typeof Bold, run: () => void) => (
    <button type="button" className={toolButton} aria-label={t(key)} title={t(key)} onClick={run}>
      <Icon className="size-4" />
    </button>
  );

  return (
    <div role="toolbar" aria-label={t("editor.md.toolbar")} className="flex flex-wrap items-center gap-0.5 border-b p-1">
      {action("seo.undo", Undo2, () => editor.dispatchCommand(UNDO_COMMAND, undefined))}
      {action("editor.md.redo", Redo2, () => editor.dispatchCommand(REDO_COMMAND, undefined))}
      <span className="bg-border mx-1 h-5 w-px" />
      {action("editor.md.paragraph", Pilcrow, () => setBlock(() => $createParagraphNode()))}
      {action("editor.md.h2", Heading2, heading("h2"))}
      {action("editor.md.h3", Heading3, heading("h3"))}
      <span className="bg-border mx-1 h-5 w-px" />
      {format("bold", "editor.md.bold", Bold)}
      {format("italic", "editor.md.italic", Italic)}
      {format("strikethrough", "editor.md.strike", Strikethrough)}
      {format("code", "editor.md.code", Code)}
      {action("menus.link", Link, () => {
        const url = prompt(t("editor.md.linkPrompt"));
        if (url !== null) editor.dispatchCommand(TOGGLE_LINK_COMMAND, url.trim() || null);
      })}
      <span className="bg-border mx-1 h-5 w-px" />
      {action("editor.md.bullets", List, () => editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined))}
      {action("editor.md.numbers", ListOrdered, () => editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined))}
      {action("editor.md.quote", Quote, () => setBlock(() => $createQuoteNode()))}
    </div>
  );
}
