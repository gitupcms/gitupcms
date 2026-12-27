/** One turn of a slash command: what the AI may answer, checked. Kept apart from the endpoint so it can be tested. */
import { limitQuestion, type ClarifyingQuestion } from "./questionnaire.ts";

export type Call = { op: string; input: Record<string, unknown>; title: string; final?: boolean };
export type Step = {
  say: string;
  /** Questions to answer before it goes on. */
  ask?: ClarifyingQuestion[];
  /** Changes to confirm. */
  calls?: Call[];
  /** A request for the file editor, and the page that shows the result. */
  edit?: string;
  page?: string;
  open?: string;
};
export type LogLine = { role: "user" | "assistant" | "result"; text: string };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const object = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export const parseReads = (answer: any): { op: string; input: Record<string, unknown> }[] => list(answer?.read).slice(0, 5).map((r) => ({ op: str(r?.op, 60), input: object(r?.input) }));

/** The AI's questions to the owner, checked. */
export const parseAsk = (ask: unknown): ClarifyingQuestion[] =>
  list(ask).slice(0, 3).flatMap((q): ClarifyingQuestion[] => {
    const question = str(q?.question, 300);
    if (!question) return [];
    const options = list(q.options).map((o) => (typeof o === "string" ? { label: str(o, 200) } : { label: str(o?.label, 200), description: str(o?.description, 300) || undefined, recommended: o?.recommended === true })).filter((o) => o.label);
    const placeholder = str(q.placeholder, 120);
    // An address or number has to be typed or pasted: picking "One video" would answer without it.
    const typed = /https?:|www\.|@|\d{3}/i.test(placeholder);
    // Links come in numbers unless the AI says there can only be one.
    const several = q.several === true || (q.several !== false && /https?:|www\./i.test(placeholder));
    return [limitQuestion({ question, why: str(q.why, 300) || undefined, options: typed ? [] : options, allow_multiple: q.multiple === true, ...(placeholder ? { placeholder } : {}), ...(several ? { several } : {}) })];
  });

/** `ops`: the operations that change something (true: can't be taken back). Null: an answer that says and does nothing. */
export const parseStep = (answer: any, ops: Map<string, boolean>, screens: string[]): Step | null => {
  const step: Step = { say: str(answer?.say, 3000) };
  const ask = parseAsk(answer?.ask);
  const calls = list(answer?.do).slice(0, 20).filter((c) => ops.has(c?.op)).map((c): Call => ({ op: c.op, input: object(c.input), title: str(c.title, 200) || c.op, ...(ops.get(c.op) ? { final: true } : {}) }));
  const edit = str(answer?.edit, 3800);
  const open = str(answer?.open, 300);
  // One thing at a time, the question first: what follows depends on its answer.
  if (ask.length) step.ask = ask;
  else if (calls.length) step.calls = calls;
  else if (edit) (step.edit = edit), (step.page = /^\/(?!\/)[^\s?#]*$/.test(str(answer?.page, 300)) ? str(answer.page, 300) : undefined);
  else if (screens.includes(open)) step.open = open;
  return step.say || step.ask || step.calls || step.edit || step.open ? step : null;
};

/** The conversation so far. When it gets long the oldest results go: what was said always stays, or it would ask again. */
export const logText = (log: unknown, max = 60_000) => {
  const lines = list(log).slice(-60).map((l) => ({ result: l?.role === "result", text: `${l?.role === "assistant" ? "You" : l?.role === "result" ? "Result" : "Owner"}: ${str(l?.text, 16_000)}` }));
  let left = max - lines.reduce((n, l) => n + (l.result ? 0 : l.text.length), 0);
  return lines.reverse().filter((l) => !l.result || (left -= l.text.length) >= 0).reverse().map((l) => l.text).join("\n\n");
};
