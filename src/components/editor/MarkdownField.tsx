import { useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import EditorJsField from "./EditorJsField";
import { canEditVisually } from "@/lib/editorjs";
import { t } from "@/lib/i18n-react";

import type { StagedImage } from "@/lib/staged";

/** `main`: the page's writing area, without a box and with only the mode switch above it. */
type Props = { main?: boolean; images: StagedImage[]; tailwind?: boolean; id: string; label: string; value: string; onChange: (value: string) => void; api: string; entryPath: string };

/** Body field: rich text ("Editor") or raw markdown ("Source"), like Pages CMS. */
export default function MarkdownField({ id, label, value, onChange, api, entryPath, images, tailwind, main = false }: Props) {
  // Bodies the visual editor would rewrite (HTML, MDX, escapes) open in Source.
  const visualOk = canEditVisually(value);
  const [mode, setMode] = useState<"editor" | "source">(() => (visualOk ? "editor" : "source"));

  const switchTo = (next: "editor" | "source") => {
    if (next === "editor" && !visualOk) return;
    setMode(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className={`flex items-center gap-2 ${main ? "justify-end" : "justify-between"}`}>
        <label htmlFor={id} className={main ? "sr-only" : "text-sm leading-none font-medium"}>{label}</label>
        <div role="tablist" aria-label={t("editor.md.mode", { label })} className="bg-muted flex rounded-md p-0.5 text-xs">
          {(["editor", "source"] as const).map((m) => {
            const disabled = m === "editor" && !visualOk;
            return (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                aria-disabled={disabled ? "true" : undefined}
                disabled={disabled}
                title={disabled ? t("editor.md.lossy") : undefined}
                onClick={() => switchTo(m)}
                className="text-muted-foreground aria-selected:bg-background aria-selected:text-foreground rounded px-2 py-0.5 aria-selected:shadow-xs disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t(m === "editor" ? "editor.md.editor" : "editor.md.source")}
              </button>
            );
          })}
        </div>
      </div>
      {mode === "source" && !visualOk && (
        <p role="note" className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          {t("editor.md.lossy")}
        </p>
      )}
      {mode === "editor" ? (
        <EditorJsField id={id} label={label} value={value ?? ""} onChange={onChange} api={api} entryPath={entryPath} images={images} tailwind={tailwind} main={main} />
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
