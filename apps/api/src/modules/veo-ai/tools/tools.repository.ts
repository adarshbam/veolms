import type { DatabaseExecutor } from "@veolms/database";
import type { LessonFlags } from "./tool-services.ts";

/** Which of these lessons have subtitles, notes, a quiz, a lab. */
export async function listLessonFlags(
  database: DatabaseExecutor,
  lessonIds: readonly string[],
): Promise<LessonFlags> {
  if (lessonIds.length === 0)
    return {
      subtitles: new Set(),
      notes: new Set(),
      quizzes: new Set(),
      labs: new Set(),
    };
  const ids = [...lessonIds];
  const [subtitles, notes, quizzes, labs] = await Promise.all([
    database
      .selectFrom("lesson_subtitles")
      .select("lesson_id")
      .where("lesson_id", "in", ids)
      .execute(),
    // A draft note counts: it is work a person already started.
    database
      .selectFrom("course_lesson_notes")
      .select("lesson_id")
      .where("lesson_id", "in", ids)
      .where("deleted_at", "is", null)
      .execute(),
    database
      .selectFrom("quiz_assignments as assignment")
      .innerJoin("quizzes as quiz", "quiz.id", "assignment.quiz_id")
      .select("assignment.lesson_id")
      .where("assignment.lesson_id", "in", ids)
      .where("assignment.deleted_at", "is", null)
      .where("quiz.deleted_at", "is", null)
      .execute(),
    database
      .selectFrom("coding_assignments as assignment")
      .innerJoin(
        "coding_exercises as exercise",
        "exercise.id",
        "assignment.exercise_id",
      )
      .select("assignment.lesson_id")
      .where("assignment.lesson_id", "in", ids)
      .where("exercise.deleted_at", "is", null)
      .execute(),
  ]);
  const set = (rows: { lesson_id: string | null }[]) =>
    new Set(rows.flatMap((row) => (row.lesson_id ? [row.lesson_id] : [])));
  return {
    subtitles: set(subtitles),
    notes: set(notes),
    quizzes: set(quizzes),
    labs: set(labs),
  };
}

/** The quiz attached to a lecture now, if any (one per lecture). */
export async function findLessonQuizId(
  database: DatabaseExecutor,
  courseId: string,
  lessonId: string,
): Promise<string | null> {
  const row = await database
    .selectFrom("quiz_assignments as assignment")
    .innerJoin("quizzes as quiz", "quiz.id", "assignment.quiz_id")
    .select("assignment.quiz_id")
    .where("assignment.course_id", "=", courseId)
    .where("assignment.lesson_id", "=", lessonId)
    .where("assignment.deleted_at", "is", null)
    .where("quiz.deleted_at", "is", null)
    .executeTakeFirst();
  return row?.quiz_id ?? null;
}
