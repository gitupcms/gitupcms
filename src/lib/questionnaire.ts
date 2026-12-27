/** Clarifying-question cards (after EmDash's questionnaire): the questions, their answers and how picking changes them. */

export interface QuestionOption {
  label: string;
  description?: string;
  recommended?: boolean;
  /** What the option stands for when its label is only for people (a template id, a locale code). */
  value?: string;
  /** A small picture left of the option (a template's screenshot). */
  thumbnail?: string | null;
  /** Colour swatches: the options become cards in two columns. */
  colors?: string[];
  /** Picked when the card opens. */
  selected?: boolean;
}

export interface ClarifyingQuestion {
  question: string;
  why?: string;
  options?: QuestionOption[];
  allow_multiple?: boolean;
  allow_custom?: boolean;
  /** Hint inside the empty answer box. */
  placeholder?: string;
  /** The own answer may be several things (links): one row each, joined by line breaks. */
  several?: boolean;
  /** No Skip button: the flow cannot go on without an answer. */
  required?: boolean;
}

export interface QuestionAnswer {
  question: string;
  selected: string[];
  custom: string;
}

export const MAX_OPTIONS = 5;
export const MAX_CUSTOM_LENGTH = 4_000;

/** EmDash's limits: options deduped by label, at most `max` of them, at most one recommended. */
export function limitQuestion(question: ClarifyingQuestion, max = MAX_OPTIONS): ClarifyingQuestion {
  const seen = new Set<string>();
  const options: QuestionOption[] = [];
  let recommended = false;
  for (const option of question.options ?? []) {
    const key = option.label.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const { recommended: rec, ...rest } = option;
    options.push(rec && !recommended ? ((recommended = true), { ...rest, recommended: true }) : rest);
    if (options.length === max) break;
  }
  return { ...question, options: options.length ? options : undefined };
}

export function createQuestionAnswers(questions: readonly ClarifyingQuestion[]): QuestionAnswer[] {
  return questions.map(({ question, options, allow_multiple }) => {
    const selected = (options ?? []).filter((o) => o.selected).map((o) => o.label);
    return { question, selected: allow_multiple ? selected : selected.slice(0, 1), custom: "" };
  });
}

/** Picking an option clears a single-choice question's own answer; a multiple-choice one keeps both. */
export function toggleQuestionOption(answers: readonly QuestionAnswer[], questions: readonly ClarifyingQuestion[], index: number, option: string): QuestionAnswer[] {
  const current = answers[index];
  const question = questions[index];
  if (!current || !question?.options?.some((o) => o.label === option)) return [...answers];
  const next = [...answers];
  next[index] = current.selected.includes(option)
    ? { ...current, selected: current.selected.filter((v) => v !== option) }
    : question.allow_multiple
      ? { ...current, selected: [...current.selected, option] }
      : { ...current, selected: [option], custom: "" };
  return next;
}

/** Typing your own answer clears a single-choice question's pick; a multiple-choice one keeps it. */
export function setQuestionCustomAnswer(answers: readonly QuestionAnswer[], questions: readonly ClarifyingQuestion[], index: number, value: string): QuestionAnswer[] {
  const current = answers[index];
  if (!current) return [...answers];
  const custom = value.slice(0, MAX_CUSTOM_LENGTH);
  const next = [...answers];
  next[index] = { ...current, custom, selected: custom.trim() && !questions[index]?.allow_multiple ? [] : current.selected };
  return next;
}

export const isAnswered = (answer: QuestionAnswer | undefined) => Boolean(answer && (answer.selected.length || answer.custom.trim()));

/** The picked options' values (their label when they have none). */
export const selectedValues = (question: ClarifyingQuestion, answer: QuestionAnswer) =>
  answer.selected.map((label) => question.options?.find((o) => o.label === label)?.value ?? label);

/** The one marked among the picked values (the default language): it stays while picked, else the first picked. */
export const primaryOf = (values: string[], current: string) => (values.includes(current) ? current : (values[0] ?? current));

/** "a, b; c" → ["a", "b", "c"]: several answers typed in one box. */
export const splitList = (text: string) =>
  text
    .split(/[\n,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);
