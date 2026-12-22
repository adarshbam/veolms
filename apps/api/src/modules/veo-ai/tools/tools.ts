import type { Database } from "@veolms/database";
import type { Kysely } from "kysely";
import { AppError } from "../../../lib/errors.ts";
import { assertCanManageCourse } from "../../quizzes/shared/quiz.types.ts";
import { getCourseOutline, listMyCourses } from "./courses.tools.ts";
import { getConfusionSummary, getLectureMaterial } from "./lecture.tools.ts";
import {
  checkQuizTool,
  getHouseStandard,
  saveQuizDraft,
} from "./quiz.tools.ts";
import type { AnyTool, ToolRunnerDeps } from "./registry.ts";
import { countCallsSince, recordCall } from "./tool-calls.repository.ts";
import { findLessonQuizId, listLessonFlags } from "./tools.repository.ts";
import { listLiveQuizQuestions } from "../context/lesson-quiz.repository.ts";
import type { ToolServices } from "./tool-services.ts";

/** Every VeoAI tool. Short on purpose: each one costs tokens in MCP later. */
export const VEO_AI_TOOLS: readonly AnyTool<ToolServices>[] = [
  listMyCourses,
  getCourseOutline,
  getLectureMaterial,
  getConfusionSummary,
  getHouseStandard,
  checkQuizTool,
  saveQuizDraft,
];

/** The runner's wiring: the audit table, the editors' course rule. */
export function createToolRunnerDeps(
  database: Kysely<Database>,
  built: Omit<ToolServices, "lessonFlags" | "livePrompts" | "lessonQuizId">,
): ToolRunnerDeps<ToolServices> {
  const services: ToolServices = {
    ...built,
    lessonFlags: (lessonIds) => listLessonFlags(database, lessonIds),
    livePrompts: async (courseId, lessonId) =>
      (await listLiveQuizQuestions(database, courseId, lessonId)).map(
        (question) => question.prompt,
      ),
    lessonQuizId: (courseId, lessonId) =>
      findLessonQuizId(database, courseId, lessonId),
  };
  return {
    tools: VEO_AI_TOOLS,
    services,
    countCallsSince: (userId, since) =>
      countCallsSince(database, userId, since),
    recordCall: (row) => recordCall(database, row),
    assertCanManage: async (actor, courseId, permission) => {
      const course = await services.courseService.findCourseById(courseId);
      if (!course)
        throw new AppError(404, "COURSE_NOT_FOUND", "Course not found.");
      await assertCanManageCourse(database, actor, course, permission);
    },
  };
}
