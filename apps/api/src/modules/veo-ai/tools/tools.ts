import { getCourseOutline, listMyCourses } from "./courses.tools.ts";
import { getConfusionSummary, getLectureMaterial } from "./lecture.tools.ts";
import {
  checkQuizTool,
  getHouseStandard,
  saveQuizDraft,
} from "./quiz.tools.ts";
import type { AnyTool } from "./registry.ts";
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
