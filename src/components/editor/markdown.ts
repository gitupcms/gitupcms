/**
 * Markdown <-> Lexical conversion for the body field. Lexical only knows the
 * CommonMark basics, so `canEditVisually` tells the form when a body holds
 * syntax (tables, HTML, MDX) that the visual editor would rewrite.
 */

import { $convertFromMarkdownString, $convertToMarkdownString, TRANSFORMERS } from "@lexical/markdown";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { ListItemNode, ListNode } from "@lexical/list";
import { LinkNode } from "@lexical/link";
import { CodeHighlightNode, CodeNode } from "@lexical/code";
import { createEditor } from "lexical";

export const NODES = [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, CodeNode, CodeHighlightNode];

export const fromMarkdown = (markdown: string) => $convertFromMarkdownString(markdown, TRANSFORMERS, undefined, true);
export const toMarkdown = () => $convertToMarkdownString(TRANSFORMERS, undefined, true);

// `_x_`/`__x__` come back as `*x*`/`**x**`: same output, so they count as unchanged.
const normalize = (markdown: string) =>
  markdown
    .replace(/\b__(\S(?:.*?\S)?)__\b/g, "**$1**")
    .replace(/\b_(\S(?:.*?\S)?)_\b/g, "*$1*")
    .replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();

/** Converts markdown to Lexical and back without a DOM. */
export const roundTrip = (markdown: string) => {
  const editor = createEditor({ nodes: NODES, onError: (e) => { throw e; } });
  editor.update(() => fromMarkdown(markdown), { discrete: true });
  return editor.getEditorState().read(() => toMarkdown());
};

/** True when opening and saving the body in the visual editor would keep it as is. */
export const canEditVisually = (markdown: string) => {
  try {
    return normalize(roundTrip(markdown)) === normalize(markdown);
  } catch {
    return false;
  }
};
