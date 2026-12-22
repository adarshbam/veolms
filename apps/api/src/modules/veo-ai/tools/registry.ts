import type {
  AiCallVia,
  Permission,
  VeoAiDoor,
  VeoAiToolKind,
  VeoAiToolName,
  VeoAiToolOutcome,
} from "@veolms/contracts";
import type { FastifyBaseLogger } from "fastify";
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
 * Where a job's ownership check lives (chat-first design, P1 checklist):
 * the registry's course check on `courseOf`, the service it calls, its own
 * code, or none because it reads nothing of the academy's.
 */
export type ToolOwnership =
  | { by: "registry" }
  | { by: "service"; where: string }
  | { by: "job"; where: string }
  | { by: "none"; why: string };

/**
 * One VeoAI tool: a plain function `(services, actor, input) -> output`.
 * It never reads the request: the app's route and MCP later both call it.
 */
export interface ToolDefinition<In, Out, Services> {
  name: VeoAiToolName;
  kind: VeoAiToolKind;
  /** The tool or door an AI app reaches it through. */
  door: VeoAiDoor;
  /** Its action inside the door; none for a plain tool. */
  action?: string;
  ownership: ToolOwnership;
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

/** The job behind a door's action (a plain tool has no action). */
export function findJob<T extends { door: VeoAiDoor; action?: string }>(
  tools: readonly T[],
  door: VeoAiDoor,
  action?: string,
): T | undefined {
  return tools.find((tool) => tool.door === door && tool.action === action);
}

/** Every job behind one door. */
export function jobsOf<T extends { door: VeoAiDoor }>(
  tools: readonly T[],
  door: VeoAiDoor,
): T[] {
  return tools.filter((tool) => tool.door === door);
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
  /**
   * Writes the call's audit row now, before the tool runs, and says how many
   * calls the person made since `since` before this one. Count and insert are
   * one step (under a lock), so calls sent at once cannot all see room left.
   */
  claimCall: (
    row: ToolCallRow,
    since: Date,
  ) => Promise<{ id: string; before: number }>;
  /** Sets how the claimed call ended. */
  finishCall: (id: string, outcome: VeoAiToolOutcome) => Promise<void>;
  logger?: Pick<FastifyBaseLogger, "error">;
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

  const parsed = tool.input.safeParse(rawInput ?? {});
  const courseId = parsed.success ? tool.courseOf(parsed.data) : null;
  const now = deps.now?.() ?? new Date();
  // Until the call ends it reads "failed": a call cut off midway stays so.
  const claim = await deps.claimCall(
    {
      user_id: actor.id,
      tool: tool.name,
      kind: tool.kind,
      course_id: courseId,
      via,
      outcome: "failed",
    },
    new Date(now.getTime() - MINUTE_MS),
  );
  // The audit write never replaces the tool's own result or error.
  const finish = (outcome: VeoAiToolOutcome) =>
    deps.finishCall(claim.id, outcome).catch((error: unknown) => {
      deps.logger?.error(
        { err: error, tool: tool.name },
        "VeoAI tool audit write failed",
      );
    });

  let output: unknown;
  try {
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
    if (claim.before >= TOOL_CALLS_PER_MINUTE)
      throw new AppError(
        429,
        "VEO_AI_TOOL_LIMIT",
        `Too many VeoAI tool calls: at most ${TOOL_CALLS_PER_MINUTE} a minute. Wait a minute and try again.`,
      );

    if (courseId !== null)
      await deps.assertCanManage(actor, courseId, tool.permission);

    output = tool.output.parse(
      await tool.run(deps.services, actor, parsed.data, { via }),
    );
  } catch (error) {
    await finish(outcomeOf(error));
    throw error;
  }
  await finish("ok");
  return output;
}
