import type {
  AiCallVia,
  Permission,
  VeoAiToolKind,
  VeoAiToolName,
  VeoAiToolOutcome,
} from "@veolms/contracts";
import type { z } from "zod";
import { AppError } from "../../../lib/errors.ts";

/** Calls one person may make in a minute, all tools together. */
export const TOOL_CALLS_PER_MINUTE = 30;
const MINUTE_MS = 60_000;

export interface ToolActor {
  id: string;
  roles: readonly string[];
}

/**
 * One VeoAI tool: a plain function `(services, actor, input) -> output`.
 * It never reads the request: the app's route and MCP later both call it.
 */
export interface ToolDefinition<In, Out, Services> {
  name: VeoAiToolName;
  kind: VeoAiToolKind;
  input: z.ZodType<In>;
  output: z.ZodType<Out>;
  /** Checked with `assertCanManageCourse` on the course `courseOf` names. */
  permission: Permission;
  /** The course the call reaches; null when it reaches none. */
  courseOf: (input: In) => string | null;
  run: (
    services: Services,
    actor: ToolActor,
    input: In,
    call: { via: AiCallVia },
  ) => Promise<Out>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a list of tools with different shapes
export type AnyTool<Services> = ToolDefinition<any, any, Services>;

export function defineTool<In, Out, Services = unknown>(
  tool: ToolDefinition<In, Out, Services>,
) {
  return tool;
}

export interface ToolCallRow {
  user_id: string;
  tool: VeoAiToolName;
  kind: VeoAiToolKind;
  course_id: string | null;
  via: AiCallVia;
  outcome: VeoAiToolOutcome;
}

export interface ToolRunnerDeps<Services> {
  tools: readonly AnyTool<Services>[];
  services: Services;
  now?: () => Date;
  countCallsSince: (userId: string, since: Date) => Promise<number>;
  recordCall: (row: ToolCallRow) => Promise<void>;
  /** 404 when the course does not exist, 403 when the actor may not manage it. */
  assertCanManage: (
    actor: ToolActor,
    courseId: string,
    permission: Permission,
  ) => Promise<void>;
}

/** A person's mistake (bad input, no right, too many calls) or ours. */
const outcomeOf = (error: unknown): VeoAiToolOutcome =>
  error instanceof AppError && error.statusCode < 500 ? "refused" : "failed";

/**
 * Runs one tool: input checked, the per-person limit, the course permission,
 * the tool, its output checked. Every call that names a real tool leaves one
 * audit row, refused and failed ones too.
 */
export async function runTool<Services>(
  deps: ToolRunnerDeps<Services>,
  actor: ToolActor,
  name: string,
  rawInput: unknown,
  via: AiCallVia,
): Promise<unknown> {
  const tool = deps.tools.find((item) => item.name === name);
  if (!tool)
    throw new AppError(
      404,
      "VEO_AI_TOOL_NOT_FOUND",
      `There is no VeoAI tool named "${name.slice(0, 60)}".`,
    );

  let courseId: string | null = null;
  const record = (outcome: VeoAiToolOutcome) =>
    deps.recordCall({
      user_id: actor.id,
      tool: tool.name,
      kind: tool.kind,
      course_id: courseId,
      via,
      outcome,
    });

  let output: unknown;
  try {
    const parsed = tool.input.safeParse(rawInput ?? {});
    if (!parsed.success)
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        `The input for ${tool.name} is not valid.`,
        parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      );
    const input = parsed.data;
    courseId = tool.courseOf(input);

    const now = deps.now?.() ?? new Date();
    const recent = await deps.countCallsSince(
      actor.id,
      new Date(now.getTime() - MINUTE_MS),
    );
    if (recent >= TOOL_CALLS_PER_MINUTE)
      throw new AppError(
        429,
        "VEO_AI_TOOL_LIMIT",
        `Too many VeoAI tool calls: at most ${TOOL_CALLS_PER_MINUTE} a minute. Wait a minute and try again.`,
      );

    if (courseId !== null)
      await deps.assertCanManage(actor, courseId, tool.permission);

    output = tool.output.parse(
      await tool.run(deps.services, actor, input, { via }),
    );
  } catch (error) {
    await record(outcomeOf(error));
    throw error;
  }
  await record("ok");
  return output;
}
