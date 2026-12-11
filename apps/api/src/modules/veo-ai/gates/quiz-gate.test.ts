import assert from "node:assert/strict";
import { test } from "node:test";
import { checkQuizDraft, samePrompt } from "./quiz-gate.ts";

function question(
  prompt: string,
  over: { options?: string[]; rightAt?: number; type?: string } = {},
) {
  const texts = over.options ?? ["one", "two", "six"];
  const rightAt = over.rightAt ?? 1;
  return {
    questionType: over.type ?? "single_choice",
    prompt,
    options: texts.map((text, index) => ({
      text,
      isCorrect: index === rightAt,
    })),
  };
}

await test("samePrompt ignores case, backticks, quotes, spacing and end punctuation", () => {
  assert.equal(samePrompt("  What is  `x`?  ", "what is x"), true);
  assert.equal(samePrompt('What does "map" do?', "What does map do."), true);
  assert.equal(samePrompt("What does map do?", "What does filter do?"), false);
});

await test("samePrompt keeps operators: code questions that differ stay different", () => {
  assert.equal(samePrompt("What is 2 + 2?", "What is 2 - 2?"), false);
  assert.equal(samePrompt("Is a == b?", "Is a === b?"), false);
  assert.equal(samePrompt("What is i++?", "What is i--?"), false);
});

await test("a repeat of a live question is an error", () => {
  const result = checkQuizDraft([question("What does `setTimeout` do?")], {
    livePrompts: ["what does setTimeout do"],
  });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, [
    {
      index: 0,
      message: "Question 1 repeats a question this lecture already has.",
    },
  ]);
});

await test("right answer always first: one warning for the draft", () => {
  const five = Array.from({ length: 5 }, (_, n) =>
    question(`Q${n}`, { rightAt: 0 }),
  );
  assert.deepEqual(checkQuizDraft(five, { livePrompts: [] }).warnings, [
    {
      index: null,
      message:
        "The right answer is option A in 5 of 5 single-choice questions.",
    },
  ]);
});

await test("the same place in 3 of 5 is not yet a pattern; 4 of 5 is", () => {
  const draft = (same: number) =>
    Array.from({ length: 5 }, (_, n) =>
      question(`Q${n}`, { rightAt: n < same ? 2 : n % 2 }),
    );
  assert.deepEqual(checkQuizDraft(draft(3), { livePrompts: [] }).warnings, []);
  assert.deepEqual(checkQuizDraft(draft(4), { livePrompts: [] }).warnings, [
    {
      index: null,
      message:
        "The right answer is option C in 4 of 5 single-choice questions.",
    },
  ]);
});

await test("three single-choice questions are too few to warn", () => {
  const three = Array.from({ length: 3 }, (_, n) =>
    question(`Q${n}`, { rightAt: 0 }),
  );
  assert.deepEqual(checkQuizDraft(three, { livePrompts: [] }).warnings, []);
});

await test("true/false and multiple-choice questions are not counted for the place", () => {
  const mixed = [
    ...Array.from({ length: 3 }, (_, n) => question(`Q${n}`, { rightAt: 0 })),
    ...Array.from({ length: 4 }, (_, n) =>
      question(`T${n}`, {
        type: "true_false",
        options: ["True", "False"],
        rightAt: 0,
      }),
    ),
  ];
  assert.deepEqual(checkQuizDraft(mixed, { livePrompts: [] }).warnings, []);
});

await test("a much longer right option warns", () => {
  const long = question("Q", {
    options: [
      "no",
      "no",
      "It runs after the current call stack is empty and the timer has passed",
    ],
    rightAt: 2,
  });
  assert.deepEqual(checkQuizDraft([long], { livePrompts: [] }).warnings, [
    {
      index: 0,
      message: "Question 1: the right option is much longer than the others.",
    },
  ]);
});

await test("a clean draft passes with nothing to say", () => {
  const mixed = [0, 1, 2, 1].map((at, n) => question(`Q${n}`, { rightAt: at }));
  assert.deepEqual(checkQuizDraft(mixed, { livePrompts: [] }), {
    ok: true,
    errors: [],
    warnings: [],
  });
});
