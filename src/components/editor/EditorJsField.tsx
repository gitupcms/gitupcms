import { useEffect, useRef } from "react";
import { blocksToMarkdown, markdownToBlocks, preserveTrailingWhitespace, type OutputBlock } from "@/lib/editorjs";
import { t } from "@/lib/i18n-react";
import "./EditorJsField.css";

type Props = { id: string; label: string; value: string; onChange: (value: string) => void };

type EditorInstance = { save: () => Promise<{ blocks: OutputBlock[] }>; destroy: () => void };

/** Body field visual editor: Editor.js over markdown blocks. */
export default function EditorJsField({ id, label, value, onChange }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  onChangeRef.current = onChange;
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    if (typeof window === "undefined" || !holder.current) return;
    let cancelled = false;
    let editor: EditorInstance | null = null;

    (async () => {
      let blocks: OutputBlock[];
      try {
        blocks = markdownToBlocks(valueRef.current);
      } catch {
        // Bodies the editor cannot represent never mount; Source keeps the original.
        return;
      }

      const [core, header, list, quote, code, inlineCode] = await Promise.all([
        import("@editorjs/editorjs"),
        import("@editorjs/header"),
        import("@editorjs/list"),
        import("@editorjs/quote"),
        import("@editorjs/code"),
        import("@editorjs/inline-code"),
      ]);
      if (cancelled || !holder.current) return;

      const EditorJS = core.default;
      const instance = new EditorJS({
        holder: holder.current,
        data: { blocks },
        placeholder: t("editor.md.placeholder"),
        inlineToolbar: true,
        tools: {
          header: { class: header.default, inlineToolbar: true, config: { levels: [1, 2, 3, 4, 5, 6], defaultLevel: 2 } },
          list: { class: list.default, inlineToolbar: true, config: { defaultStyle: "unordered" } },
          quote: { class: quote.default, inlineToolbar: true },
          code: { class: code.default },
          inlineCode: { class: inlineCode.default },
        },
        onChange: async () => {
          if (cancelled || !editor) return;
          try {
            const saved = await editor.save();
            const markdown = preserveTrailingWhitespace(blocksToMarkdown(saved.blocks as OutputBlock[]), valueRef.current);
            // Only real changes write back, so opening an entry never rewrites its body.
            if (markdown === valueRef.current) return;
            valueRef.current = markdown;
            onChangeRef.current(markdown);
          } catch {
            // Never overwrite the body when conversion fails.
          }
        },
      } as any);
      editor = instance as unknown as EditorInstance;
    })();

    return () => {
      cancelled = true;
      editor?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="dark:bg-input/30 border-input focus-within:border-ring focus-within:ring-ring/50 overflow-hidden rounded-lg border p-4 focus-within:ring-3"
      data-editorjs-field
    >
      <div id={id} ref={holder} aria-label={label} className="min-h-80 text-sm leading-7 outline-none" />
    </div>
  );
}
