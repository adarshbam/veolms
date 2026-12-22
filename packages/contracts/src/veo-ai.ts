import { z } from "zod";
import { createQuizQuestionRequestSchema } from "./quiz.ts";

const uuid = z.uuid();

/**
 * VeoAI tools: small, permission-checked jobs that read a course and save
 * drafts. The app calls them through one staff route now; a teacher's own
 * assistant (MCP) calls the same jobs later. Every result is a draft a
 * person publishes: there is no publish tool and no delete tool.
 */
export const veoAiToolNameSchema = z.enum([
  "list_my_courses",
  "get_course_outline",
  "get_lecture_material",
  "get_confusion_summary",
  "get_house_standard",
  "check_quiz",
  "save_quiz_draft",
]);
export type VeoAiToolName = z.infer<typeof veoAiToolNameSchema>;

/** A read changes nothing; a change saves a draft. */
export const veoAiToolKindSchema = z.enum(["read", "change"]);
export type VeoAiToolKind = z.infer<typeof veoAiToolKindSchema>;

/** How a call ended, as the audit row keeps it. */
export const veoAiToolOutcomeSchema = z.enum(["ok", "refused", "failed"]);
export type VeoAiToolOutcome = z.infer<typeof veoAiToolOutcomeSchema>;

const courseInput = z.strictObject({ courseId: uuid });
const lessonInput = z.strictObject({ courseId: uuid, lessonId: uuid });

export const listMyCoursesInputSchema = z.strictObject({});
export const listMyCoursesOutputSchema = z.object({
  courses: z.array(
    z.object({
      id: uuid,
      title: z.string(),
      status: z.string(),
      totalSections: z.number().int(),
      totalLessons: z.number().int(),
    }),
  ),
});

export const getCourseOutlineInputSchema = courseInput;
export const courseOutlineLessonSchema = z.object({
  id: uuid,
  title: z.string(),
  /** video, audio, image, document or quiz. */
  kind: z.string(),
  hasVideo: z.boolean(),
  hasSubtitles: z.boolean(),
  hasNotes: z.boolean(),
  hasQuiz: z.boolean(),
  hasLab: z.boolean(),
});
export const getCourseOutlineOutputSchema = z.object({
  courseId: uuid,
  title: z.string(),
  sections: z.array(
    z.object({
      id: uuid,
      title: z.string(),
      lessons: z.array(courseOutlineLessonSchema),
    }),
  ),
});

export const getLectureMaterialInputSchema = lessonInput;
export const getLectureMaterialOutputSchema = z.object({
  courseTitle: z.string(),
  lessonTitle: z.string(),
  sectionTitle: z.string().nullable(),
  number: z.number().int(),
  /** Little to write from: no subtitles and few notes. */
  thin: z.boolean(),
  text: z.string(),
});

export const getConfusionSummaryInputSchema = lessonInput;
/** The stored summary only: concepts, never a learner's words or name. */
export const getConfusionSummaryOutputSchema = z.object({
  concepts: z.array(
    z.object({
      concept: z.string(),
      confuses: z.string(),
      comments: z.number(),
      wrongShare: z.number().nullable(),
    }),
  ),
  builtAt: z.string().nullable(),
});

export const getHouseStandardInputSchema = z.strictObject({
  kind: z.literal("quiz"),
});
export const getHouseStandardOutputSchema = z.object({
  kind: z.literal("quiz"),
  /** What blocks a save. */
  floor: z.array(z.string()),
  /** What is shown to the teacher, not blocking. */
  warnings: z.array(z.string()),
  /** How a good one is built; not checked. */
  guidance: z.array(z.string()),
  writingStyle: z.string(),
});

const gateIssueSchema = z.object({
  index: z.number().int().nullable(),
  message: z.string(),
});
export const veoAiGateResultSchema = z.object({
  ok: z.boolean(),
  errors: z.array(gateIssueSchema),
  warnings: z.array(gateIssueSchema),
});

export const checkQuizInputSchema = z.strictObject({
  courseId: uuid,
  lessonId: uuid,
  questions: z.array(createQuizQuestionRequestSchema).min(1).max(50),
});
export const checkQuizOutputSchema = veoAiGateResultSchema;

export const saveQuizDraftInputSchema = checkQuizInputSchema.extend({
  /** Used only when the lesson has no quiz yet. */
  title: z.string().trim().min(1).max(255).optional(),
});
export const saveQuizDraftOutputSchema = z.object({
  saved: z.boolean(),
  /** The draft quiz the questions went to; null when nothing was saved. */
  quizId: uuid.nullable(),
  check: veoAiGateResultSchema,
});

export type SaveQuizDraftInput = z.infer<typeof saveQuizDraftInputSchema>;
export type CheckQuizInput = z.infer<typeof checkQuizInputSchema>;
