import { useEffect, useId, useReducer, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, CircleHelp, LayoutTemplate, Plus, X } from "lucide-react";
import { button, inputClass } from "@/components/ui/island";
import { t } from "@/lib/i18n-react";
import { createQuestionAnswers, isAnswered, MAX_CUSTOM_LENGTH, primaryOf, selectedValues, setQuestionCustomAnswer, toggleQuestionOption, type ClarifyingQuestion, type QuestionAnswer } from "@/lib/questionnaire";

type Props = {
  questions: ClarifyingQuestion[];
  onSubmit: (answers: QuestionAnswer[]) => void;
  /** The X: drops the whole flow. */
  onDismiss: () => void;
  /** Back on the first question: the card before this one. */
  onBack?: () => void;
  /** Your own answer as you type it (a city to look up). */
  onCustomChange?: (index: number, value: string) => void;
  /** An option was picked (a palette to show in the preview), before Next. */
  onPick?: (label: string) => void;
  /** Where this card is in a longer flow ("2/5"); else its own questions are counted. */
  position?: { index: number; total: number };
  error?: string;
  busy?: boolean;
  /** Options still on their way (AI suggestions): placeholder rows while the card has none. */
  loading?: boolean;
  title?: string;
  subtitle?: string;
  /** One of the picked options marked as the main one (the default language): a radio on each picked row. */
  primary?: { value: string; onChange: (value: string) => void; label: string };
  /** A card's own fields under the question (the location pages picker), and whether Next is allowed (else: an answer is needed). */
  children?: ReactNode;
  ready?: boolean;
};

type Action = { type: "toggle"; index: number; option: string } | { type: "custom"; index: number; value: string } | { type: "preset"; index: number };

/** An answer of several things, one row each. Pasting a whole list fills as many rows. */
function Rows({ value, question, disabled, onChange }: { value: string; question: ClarifyingQuestion; disabled: boolean; onChange: (value: string) => void }) {
  const rows = value.split("\n");
  const box = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState(-1);
  useEffect(() => {
    if (focus >= 0) box.current?.querySelectorAll("input")[focus]?.focus(), setFocus(-1);
  }, [focus]);
  const add = () => (onChange([...rows, ""].join("\n")), setFocus(rows.length));
  return (
    <div ref={box} className="flex flex-col gap-2">
      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-1">
          <input
            type="text"
            value={row}
            disabled={disabled}
            placeholder={question.placeholder}
            aria-label={`${t("questions.ownFor", { question: question.question })} (${i + 1})`}
            onChange={(e) => onChange(rows.map((r, j) => (j === i ? e.target.value : r)).join("\n"))}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text").trim();
              // Lines, or links one after another.
              const parts = /^(https?:\/\/\S+\s+)+https?:\/\/\S+$/.test(text) ? text.split(/\s+/) : text.split(/\s*\n\s*/).filter(Boolean);
              if (parts.length < 2) return;
              e.preventDefault();
              onChange([...rows.slice(0, i), ...(row.trim() ? [row] : []), ...parts, ...rows.slice(i + 1)].join("\n"));
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (i < rows.length - 1) setFocus(i + 1);
              else if (row.trim()) add();
            }}
            className={inputClass + " h-9 min-w-0 flex-1"}
          />
          {rows.length > 1 && (
            <button type="button" disabled={disabled} aria-label={`${t("questions.removeRow")} (${i + 1})`} title={t("questions.removeRow")} onClick={() => onChange(rows.filter((_, j) => j !== i).join("\n"))} className={button("ghost", "icon") + " text-muted-foreground"}>
              <X />
            </button>
          )}
        </div>
      ))}
      <button type="button" disabled={disabled} onClick={add} className={button("outline", "sm") + " self-start"}>
        <Plus /> {t("questions.addRow")}
      </button>
    </div>
  );
}

/** A card of questions, one at a time: options (radio, or checkboxes when several fit), your own answer, Back / Skip / Next. */
export default function ClarifyingQuestions({ questions, onSubmit, onDismiss, onBack, onCustomChange, onPick, position, error, busy = false, loading = false, title = t("questions.title"), subtitle = t("questions.subtitle"), primary, children, ready }: Props) {
  const reducer = (answers: QuestionAnswer[], a: Action) =>
    a.type === "toggle"
      ? toggleQuestionOption(answers, questions, a.index, a.option)
      : a.type === "custom"
        ? setQuestionCustomAnswer(answers, questions, a.index, a.value)
        : // Options that arrived after the card opened: their picks, unless you already answered.
          answers.map((x, i) => (i === a.index && !x.selected.length && !x.custom.trim() ? createQuestionAnswers([questions[i]])[0] : x));
  const [answers, dispatch] = useReducer(reducer, questions, createQuestionAnswers);
  const hadOptions = useRef(questions.map((q) => Boolean(q.options?.length)));
  useEffect(() => {
    questions.forEach((q, i) => {
      if (hadOptions.current[i] || !q.options?.length) return;
      hadOptions.current[i] = true;
      dispatch({ type: "preset", index: i });
    });
  }, [questions.map((q) => q.options?.length ?? 0).join()]);
  const [current, setCurrent] = useState(0);
  const legend = useRef<HTMLLegendElement>(null);
  const id = useId();
  useEffect(() => void legend.current?.focus(), [current]);
  // Unpicking the main option moves the mark to the first picked one.
  const lead = primary && questions[current] && answers[current] ? primaryOf(selectedValues(questions[current], answers[current]), primary.value) : undefined;
  useEffect(() => {
    if (primary && lead !== undefined && lead !== primary.value) primary.onChange(lead);
  }, [lead]);

  const question = questions[current];
  const answer = answers[current];
  if (!question || !answer) return null;
  const isLast = current === questions.length - 1;
  const step = (position?.index ?? 0) + current;
  const total = position?.total ?? questions.length;
  const final = step === total - 1;
  const canNext = ready ?? isAnswered(answer);
  // Skipping leaves the question unanswered: the flow uses its default.
  const next = (skip = false) => {
    const out = skip ? answers.map((a, i) => (i === current ? { ...a, selected: [], custom: "" } : a)) : answers;
    if (isLast) onSubmit(out);
    else setCurrent(current + 1);
  };

  return (
    <section className="bg-card text-card-foreground flex flex-col rounded-xl border p-3 shadow-sm" aria-label={title}>
      <div className="mb-2.5 flex items-start gap-2.5">
        <span className="bg-primary/10 text-primary mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg">
          <CircleHelp className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium">{title}</h3>
          <p className="text-muted-foreground mt-0.5 text-xs">{subtitle}</p>
        </div>
        <span className="sr-only" aria-live="polite">
          {t("questions.progress", { n: step + 1, total })}
        </span>
        <div className="-mt-1 -me-1 flex shrink-0 items-center gap-2">
          <span className="text-muted-foreground text-xs font-medium tabular-nums" aria-hidden="true">
            {step + 1}/{total}
          </span>
          <button type="button" onClick={onDismiss} disabled={busy} className={button("ghost", "icon") + " text-muted-foreground"} aria-label={t("questions.dismiss")}>
            <X />
          </button>
        </div>
      </div>

      <div className="mb-3 flex gap-1" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`h-1 flex-1 rounded-full ${i < step ? "bg-primary" : i === step ? "bg-primary/60" : "bg-muted"}`} />
        ))}
      </div>

      <fieldset key={current} className="m-0 flex min-w-0 flex-col border-0 p-0" aria-describedby={question.why ? `${id}-why` : undefined}>
        <legend ref={legend} tabIndex={-1} className="text-sm font-medium break-words outline-none">
          {question.question}
        </legend>
        {question.why && (
          <p id={`${id}-why`} className="text-muted-foreground mt-1 text-xs break-words">
            {question.why}
          </p>
        )}
        <div className="mt-2 flex flex-col gap-2">
          {question.options?.length ? (
            <div className={question.options[0].colors ? "relative grid grid-cols-2 gap-2" : "relative flex max-h-80 flex-col gap-1 overflow-y-auto"}>
              {question.options.map((option, i) => {
                const checked = answer.selected.includes(option.label);
                const oid = `${id}-${current}-${i}`;
                const value = option.value ?? option.label;
                const row = (
                  <label key={option.label} className={`${primary ? "min-w-0 flex-1 " : ""}flex min-h-10 cursor-pointer rounded-lg text-sm transition-colors ${option.colors ? `has-focus-visible:ring-ring/50 has-focus-visible:ring-3 flex-col gap-2 border p-2.5 ${checked ? "border-primary" : ""}` : "items-start gap-2.5 px-2 py-2"} ${checked ? "bg-muted" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                    <input
                      type={question.allow_multiple ? "checkbox" : "radio"}
                      name={`${id}-${current}`}
                      checked={checked}
                      disabled={busy}
                      aria-labelledby={`${oid}-label`}
                      aria-describedby={option.description ? `${oid}-description` : undefined}
                      onChange={() => (dispatch({ type: "toggle", index: current, option: option.label }), onPick?.(option.label))}
                      className="peer sr-only"
                    />
                    {option.colors && (
                      <span aria-hidden="true" className="flex h-7 overflow-hidden rounded-md border">
                        {option.colors.map((c, k) => (
                          <span key={k} className="flex-1" style={{ background: c }} />
                        ))}
                      </span>
                    )}
                    <span
                      hidden={Boolean(option.colors)}
                      aria-hidden="true"
                      className={`border-input bg-background peer-focus-visible:ring-ring/50 mt-0.5 flex size-4 shrink-0 items-center justify-center border shadow-xs [[hidden]]:hidden peer-focus-visible:ring-3 ${question.allow_multiple ? "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground rounded-sm" : "peer-checked:border-primary rounded-full"}`}
                    >
                      {question.allow_multiple ? <Check className={`size-3 ${checked ? "" : "opacity-0"}`} /> : <span className={`bg-primary size-2 rounded-full ${checked ? "" : "opacity-0"}`} />}
                    </span>
                    {option.thumbnail !== undefined &&
                      (option.thumbnail ? (
                        <img src={option.thumbnail} alt="" className="aspect-video w-20 shrink-0 rounded border object-cover object-top" />
                      ) : (
                        <span className="bg-muted flex aspect-video w-20 shrink-0 items-center justify-center rounded border">
                          <LayoutTemplate className="text-muted-foreground size-4" />
                        </span>
                      ))}
                    <span className="flex min-w-0 flex-col break-words">
                      <span className={checked ? "text-foreground" : ""}>
                        <span id={`${oid}-label`}>{option.label}</span>
                        {option.recommended && <span className="bg-primary/10 text-primary ms-1.5 inline-block rounded-full px-1.5 align-[1px] text-[11px] leading-4 font-medium">{t("questions.recommended")}</span>}
                      </span>
                      {option.description && (
                        <span id={`${oid}-description`} className="text-muted-foreground mt-0.5 text-xs">
                          {option.description}
                        </span>
                      )}
                    </span>
                  </label>
                );
                return primary ? (
                  <div key={option.label} className="flex items-center gap-1">
                    {row}
                    {checked && (
                      <label className="text-muted-foreground flex shrink-0 cursor-pointer items-center gap-1.5 px-2 text-xs">
                        <input type="radio" name={`${id}-primary`} checked={lead === value} disabled={busy} onChange={() => primary.onChange(value)} className="accent-primary size-3.5" />
                        {primary.label}
                      </label>
                    )}
                  </div>
                ) : (
                  row
                );
              })}
            </div>
          ) : null}
          {/* Under the options too: a guess shown while the rest is still coming. */}
          {loading ? (
            <div className="flex flex-col gap-1" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex min-h-10 items-center gap-2.5 px-2 py-2">
                  <span className={`bg-muted size-4 shrink-0 animate-pulse ${question.allow_multiple ? "rounded-sm" : "rounded-full"}`} />
                  <span className="bg-muted h-3.5 animate-pulse rounded" style={{ width: `${60 - i * 12}%` }} />
                </div>
              ))}
            </div>
          ) : null}
          {children}
          {/* Hidden while suggestions load: typing then would look like the only way to answer. */}
          {question.several && !loading ? (
            <Rows value={answer.custom} question={question} disabled={busy} onChange={(value) => dispatch({ type: "custom", index: current, value })} />
          ) : question.allow_custom !== false && !loading && (
            // Several lines: a one-line box would glue pasted links together.
            <textarea
              rows={1}
              value={answer.custom}
              onChange={(e) => (dispatch({ type: "custom", index: current, value: e.target.value }), onCustomChange?.(current, e.target.value))}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && canNext && (e.preventDefault(), next())}
              disabled={busy}
              maxLength={MAX_CUSTOM_LENGTH}
              placeholder={question.placeholder ?? (question.options?.length ? t("questions.addOwn") : t("questions.typeAnswer"))}
              aria-label={t("questions.ownFor", { question: question.question })}
              className={inputClass + " field-sizing-content max-h-40 min-h-9 resize-none py-1.5"}
            />
          )}
          {error && (
            <p role="alert" className="text-destructive text-xs">
              {error}
            </p>
          )}
        </div>
      </fieldset>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => (current > 0 ? setCurrent(current - 1) : onBack?.())} disabled={busy || (current === 0 && !onBack)} className={button("ghost") + " text-muted-foreground"}>
          <ArrowLeft /> {t("common.back")}
        </button>
        <div className="ms-auto flex items-center gap-2">
          {!question.required && (
            <button type="button" onClick={() => next(true)} disabled={busy} className={button("outline")}>
              {final ? t("questions.skipFinish") : t("questions.skip")}
            </button>
          )}
          <button type="button" onClick={() => next()} disabled={busy || !canNext} className={button("primary")}>
            {final ? (
              <>
                <Check /> {t("questions.submit")}
              </>
            ) : (
              <>
                {t("questions.next")} <ArrowRight />
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
