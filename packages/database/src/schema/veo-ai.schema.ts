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

/**
 * One row per VeoAI tool call: who, which tool, which course, from where and
 * how it ended. Also the count behind the per-teacher limit. Holds no input
 * or output text.
 */
export interface VeoAiToolCallTable {
  id: Generated<string>;
  user_id: string;
  tool: string;
  /** The plain tool or door it is reached through, and its action there. */
  door: string;
  action: string | null;
  kind: "read" | "change" | "confirm";
  course_id: string | null;
  /** The AI app connection; null from the app. */
  connection_id: string | null;
  via: "app" | "mcp";
  outcome: "ok" | "refused" | "failed" | "limited";
  /** The course and other ids the call reached. */
  touched_ids: Generated<string[]>;
  created_at: Generated<Date>;
  /** Set once when the call ends; the row is frozen from then on. */
  finished_at: Date | null;
}

/** One staff person's stand-in code for one learner (`L-K7QF2M`). */
export interface LearnerCodeTable {
  staff_id: string;
  learner_id: string;
  code: string;
  created_at: Generated<Date>;
}
