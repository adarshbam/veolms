import type { Generated } from "kysely";

/**
 * What confuses one lecture's learners, as the AI summarised it from their
 * comments (names removed) and quiz answers. One row per lecture; holds no
 * learner text.
 */
export interface LessonConfusionSummaryTable {
  lesson_id: string;
  course_id: string;
  /** `{ concepts: [{ concept, confuses, comments, wrongShare }] }`. */
  summary: unknown;
  /** How many comments the lecture had when this was built. */
  comment_count: number;
  /** How many quiz answers went into it. */
  answer_count: number;
  /** A hash of what was sent: the same input is never summarised twice. */
  input_hash: string;
  model: string | null;
  built_by: string | null;
  built_at: Generated<Date>;
}
