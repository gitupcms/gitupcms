import { useEffect, useRef } from "react";
import { blocksToMarkdown, markdownToBlocks, preserveOuterWhitespace, type OutputBlock } from "@/lib/editorjs";
import { t } from "@/lib/i18n-react";
import { toRepoPath } from "./paths";
import "./EditorJsField.css";

import type { StagedImage } from "@/lib/staged";

/** `images`: uploads waiting for the entry to be saved, in the same commit. */
type Props = { main?: boolean; images: StagedImage[]; tailwind?: boolean; id: string; label: string; value: string; onChange: (value: string) => void; api: string; entryPath: string };

type EditorInstance = { save: () => Promise<{ blocks: OutputBlock[] }>; destroy: () => void };

/** Body field visual editor: Editor.js over markdown blocks. */
export default function EditorJsField({ id, label, value, onChange, api, entryPath, images, tailwind = false, main = false }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  onChangeRef.current = onChange;
  const entryPathRef = useRef(entryPath);
  entryPathRef.current = entryPath;
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    if (typeof window === "undefined" || !holder.current) return;
    let cancelled = false;
    let editor: EditorInstance | null = null;
    /** Staged images by path: they are not in the repo yet. */
    const previews = ((images as any).previews ??= new Map<string, string>()) as Map<string, string>;

    (async () => {
      let blocks: OutputBlock[];
      try {
        blocks = markdownToBlocks(valueRef.current);
      } catch {
        // Bodies the editor cannot represent never mount; Source keeps the original.
        return;
      }

      const [core, { editorTools, editorTexts, fileToDataUrl, TOOLS_CSS }] = await Promise.all([import("@editorjs/editorjs"), import("@/lib/editorjs-tools")]);
      if (cancelled || !holder.current) return;

      if (!document.getElementById("editorjs-tools-css")) document.head.append(Object.assign(document.createElement("style"), { id: "editorjs-tools-css", textContent: TOOLS_CSS }));
      const EditorJS = core.default;
      const instance = new EditorJS({
        holder: holder.current,
        data: { blocks },
        placeholder: t("editor.md.placeholder"),
        inlineToolbar: true,
        i18n: editorTexts(t),
        tools: editorTools({
          t,
          upload: async (file) => {
            const data = await fileToDataUrl(file);
            const res = await fetch(`${api}/visual/edit`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "upload", path: entryPathRef.current, name: file.name, data, taken: images.map((i) => i.path) }),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.data?.url) throw new Error(json?.error);
            images.push({ path: json.data.path, blob: json.data.blob });
            previews.set(json.data.path, data);
            return json.data.url;
          },
          preview: (url) => {
            const path = toRepoPath(url, entryPathRef.current);
            return path ? previews.get(path) ?? `${api}/raw?path=${encodeURIComponent(path)}` : url;
          },
        }),
        onChange: async () => {
          if (cancelled || !editor) return;
          try {
            const saved = await editor.save();
            const markdown = preserveOuterWhitespace(blocksToMarkdown(saved.blocks as OutputBlock[], { tailwind }), valueRef.current);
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
      className={main ? "" : "dark:bg-input/30 border-input focus-within:border-ring focus-within:ring-ring/50 overflow-hidden rounded-lg border p-4 focus-within:ring-3"}
      data-editorjs-field={main ? "main" : ""}
    >
      <div id={id} ref={holder} aria-label={label} className={`min-h-80 outline-none ${main ? "text-[1.0625rem] leading-7" : "text-sm leading-7"}`} />
    </div>
  );
}
