/**
 * The quiz gate: what is checked on a drafted quiz beyond each question's
 * own shape (option counts and right answers are checked where the AI's
 * answer is converted, in question-ai/quiz-ai.convert.ts).
 */
import type { GateIssue, GateResult } from "./gate.ts";

/** The parts of a drafted question the gate reads. */
export interface QuizDraftQuestion {
  questionType: string;
  prompt: string;
  options: readonly { text: string; isCorrect: boolean }[];
}

/** Below this many single-choice questions a pattern is chance. */
export const MIN_FOR_PLACE = 4;
/** The right answer in one place in more than this share is a pattern. */
export const SAME_PLACE_SHARE = 0.6;
/** A right option this many times the others' mean length stands out... */
export const LONGER_RATIO = 1.8;
/** ...when it is also at least this many characters longer. */
export const LONGER_BY_CHARS = 20;

/**
 * Lower case, without backticks and quotes, without the punctuation that
 * ends a sentence or clause, spaces collapsed. Operators stay: "2 + 2" and
 * "2 - 2", or "==" and "===", are different questions.
 */
function normalise(prompt: string) {
  return prompt
    .toLowerCase()
    .replace(/[`'"‘’“”]/gu, "")
    .replace(/[.,;:!?]+(?=\s|$)/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

export function samePrompt(left: string, right: string): boolean {
  return normalise(left) === normalise(right);
}

const letter = (place: number) => String.fromCharCode(65 + place);

export function checkQuizDraft(
  questions: readonly QuizDraftQuestion[],
  context: { livePrompts: readonly string[] },
): GateResult {
  const errors: GateIssue[] = [];
  const warnings: GateIssue[] = [];
  const live = new Set(context.livePrompts.map(normalise));

  // Where the one right option sits, over the single-choice questions.
  const places = new Map<number, number>();
  let singleChoice = 0;

  questions.forEach((question, index) => {
    const at = `Question ${index + 1}`;
    if (live.has(normalise(question.prompt)))
      errors.push({
        index,
        message: `${at} repeats a question this lecture already has.`,
      });

    const right = question.options.filter((option) => option.isCorrect);
    const wrong = question.options.filter((option) => !option.isCorrect);
    if (right.length !== 1) return;

    if (question.questionType === "single_choice") {
      singleChoice += 1;
      const place = question.options.indexOf(right[0]!);
      places.set(place, (places.get(place) ?? 0) + 1);
    }

    if (wrong.length > 0) {
      const mean =
        wrong.reduce((sum, option) => sum + option.text.length, 0) /
        wrong.length;
      const length = right[0]!.text.length;
      if (length >= mean * LONGER_RATIO && length - mean >= LONGER_BY_CHARS)
        warnings.push({
          index,
          message: `${at}: the right option is much longer than the others.`,
        });
    }
  });

  if (singleChoice >= MIN_FOR_PLACE) {
    const [place, count] = [...places.entries()].sort(
      (left, right) => right[1] - left[1],
    )[0]!;
    if (count / singleChoice > SAME_PLACE_SHARE)
      warnings.unshift({
        index: null,
        message: `The right answer is option ${letter(place)} in ${count} of ${singleChoice} single-choice questions.`,
      });
  }

  return { ok: errors.length === 0, errors, warnings };
}
