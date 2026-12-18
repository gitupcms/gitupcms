import { test } from "node:test";
import assert from "node:assert/strict";

const { createQuestionAnswers, isAnswered, limitQuestion, selectedValues, setQuestionCustomAnswer, splitList, toggleQuestionOption } = await import("./questionnaire.ts");

test("options are deduped, at most five, with one recommended", () => {
  const q = limitQuestion({
    question: "Size?",
    options: [{ label: "A", recommended: true }, { label: "a" }, { label: "B", recommended: true }, { label: "C" }, { label: "D" }, { label: "E" }, { label: "F" }],
  });
  assert.deepEqual(q.options, [{ label: "A", recommended: true }, { label: "B" }, { label: "C" }, { label: "D" }, { label: "E" }]);
  assert.equal(limitQuestion({ question: "x", options: [{ label: "A" }, { label: "B" }] }, 1).options?.length, 1);
  assert.equal(limitQuestion({ question: "x", options: [] }).options, undefined);
});

test("answers start from the preselected options", () => {
  const qs = [
    { question: "Many", allow_multiple: true, options: [{ label: "A", selected: true }, { label: "B", selected: true }] },
    { question: "One", options: [{ label: "A", selected: true }, { label: "B", selected: true }] },
    { question: "Free" },
  ];
  assert.deepEqual(createQuestionAnswers(qs), [
    { question: "Many", selected: ["A", "B"], custom: "" },
    { question: "One", selected: ["A"], custom: "" },
    { question: "Free", selected: [], custom: "" },
  ]);
});

test("a single-choice question: picking clears your own answer and typing clears the pick", () => {
  const qs = [{ question: "One", options: [{ label: "A" }, { label: "B" }] }];
  let a = createQuestionAnswers(qs);
  a = setQuestionCustomAnswer(a, qs, 0, "mine");
  assert.deepEqual(a[0], { question: "One", selected: [], custom: "mine" });
  a = toggleQuestionOption(a, qs, 0, "A");
  assert.deepEqual(a[0], { question: "One", selected: ["A"], custom: "" });
  a = toggleQuestionOption(a, qs, 0, "B");
  assert.deepEqual(a[0].selected, ["B"]);
  a = toggleQuestionOption(a, qs, 0, "B");
  assert.equal(isAnswered(a[0]), false);
  assert.deepEqual(toggleQuestionOption(a, qs, 0, "Nope"), a);
  a = toggleQuestionOption(a, qs, 0, "A");
  a = setQuestionCustomAnswer(a, qs, 0, "x");
  assert.deepEqual(a[0].selected, []);
});

test("a multiple-choice question keeps the picks and your own answer together", () => {
  const qs = [{ question: "Many", allow_multiple: true, options: [{ label: "Turkish (tr)", value: "tr" }, { label: "English (en)", value: "en" }] }];
  let a = createQuestionAnswers(qs);
  a = toggleQuestionOption(a, qs, 0, "Turkish (tr)");
  a = setQuestionCustomAnswer(a, qs, 0, "de, fr");
  a = toggleQuestionOption(a, qs, 0, "English (en)");
  assert.deepEqual(a[0], { question: "Many", selected: ["Turkish (tr)", "English (en)"], custom: "de, fr" });
  assert.deepEqual(selectedValues(qs[0], a[0]), ["tr", "en"]);
  assert.deepEqual(splitList(a[0].custom), ["de", "fr"]);
  assert.equal(isAnswered({ question: "x", selected: [], custom: "  " }), false);
});

test("the default stays while picked, else moves to the first picked", async () => {
  const { primaryOf } = await import("./questionnaire.ts");
  assert.equal(primaryOf(["tr", "en"], "en"), "en");
  assert.equal(primaryOf(["tr", "en"], "de"), "tr");
  assert.equal(primaryOf([], "de"), "de");
});
