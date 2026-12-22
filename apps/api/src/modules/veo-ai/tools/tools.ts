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
import { claimCall, finishCall } from "./tool-calls.repository.ts";
import { codesFor } from "./learner-codes.repository.ts";
import { createPendingActionService } from "../confirm/pending-actions.service.ts";
import {
  findLessonQuizId,
  listLessonFlags,
  listLessonQuizLatestPrompts,
} from "./tools.repository.ts";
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
  built: Omit<
    ToolServices,
    "lessonFlags" | "livePrompts" | "lessonQuizId" | "assertCanManage"
  >,
): ToolRunnerDeps<ToolServices> {
  const services: ToolServices = {
    ...built,
    lessonFlags: (lessonIds) => listLessonFlags(database, lessonIds),
    livePrompts: async (courseId, lessonId) => {
      const [live, latest] = await Promise.all([
        listLiveQuizQuestions(database, courseId, lessonId),
        listLessonQuizLatestPrompts(database, courseId, lessonId),
      ]);
      return [...live.map((question) => question.prompt), ...latest];
    },
    lessonQuizId: (courseId, lessonId) =>
      findLessonQuizId(database, courseId, lessonId),
    assertCanManage: async (actor, courseId, permission) => {
      const course = await built.courseService.findCourseById(courseId);
      if (!course)
        throw new AppError(404, "COURSE_NOT_FOUND", "Course not found.");
      await assertCanManageCourse(database, actor, course, permission);
    },
  };
  return {
    tools: VEO_AI_TOOLS,
    services,
    claimCall: (row, now) => claimCall(database, row, now),
    finishCall: (id, outcome, touched) =>
      finishCall(database, id, outcome, touched),
    assertCanManage: services.assertCanManage,
    createPending: createPendingActionService({ database }).create,
    codesFor: (staffId, learnerIds) => codesFor(database, staffId, learnerIds),
  };
}
