import {
  pendingActionDraftSchema,
  VEO_AI_DATA_NOTE,
  type PendingActionAnswer,
  type PendingActionDraft,
  type AiCallVia,
  type Permission,
  type VeoAiDoor,
  type VeoAiToolKind,
  type VeoAiToolName,
  type VeoAiToolOutcome,
} from "@veolms/contracts";
import type { FastifyBaseLogger } from "fastify";
import type { z } from "zod";
import { AppError } from "../../../lib/errors.ts";
import { safeError, toLearnerCodes } from "./learner-codes.ts";

/** Calls one person may make in a minute, all tools together. */
export const TOOL_CALLS_PER_MINUTE = 30;
/** Calls one person may make in 24 hours (chat-first design 6.4). */
export const TOOL_CALLS_PER_DAY = 2000;
/** Change and confirm calls one person may make in a minute. */
export const CHANGE_CALLS_PER_MINUTE = 10;

export interface ToolActor {
  id: string;
  roles: readonly string[];
  /** The AI app connection the call came through; none from the app. */
  connectionId?: string | null;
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
  /**
   * Its answer holds course or learner text, which could be written to
   * trick an AI: to an AI app it goes as `{ data, note }`.
   */
  untrusted?: boolean;
  input: z.ZodType<In>;
  output: z.ZodType<Out>;
  /** Checked with `assertCanManageCourse` on the course `courseOf` names. */
  permission: Permission;
  /** The course the call reaches; null when it reaches none. */
  courseOf: (input: In) => string | null;
  /** Ids besides the course that the call touched, for the audit row. */
  touches?: (input: In, output: Out) => string[];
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
  door: VeoAiDoor;
  action: string | null;
  kind: VeoAiToolKind;
  course_id: string | null;
  connection_id: string | null;
  via: AiCallVia;
  outcome: VeoAiToolOutcome;
}

/** The person's earlier calls that count against the limits, limited ones left out. */
export interface ToolCallCounts {
  id: string;
  /** All calls in the last minute. */
  minute: number;
  /** All calls in the last 24 hours. */
  day: number;
  /** Change and confirm calls in the last minute. */
  changes: number;
}

export interface ToolRunnerDeps<Services> {
  tools: readonly AnyTool<Services>[];
  services: Services;
  now?: () => Date;
  /**
   * Writes the call's audit row now, before the tool runs, and counts the
   * person's calls before this one (see ToolCallCounts). Count and insert
   * are one step (under a lock), so calls sent at once cannot all see room.
   */
  claimCall: (row: ToolCallRow, now: Date) => Promise<ToolCallCounts>;
  /** Sets how the claimed call ended and what it touched; once only. */
  finishCall: (
    id: string,
    outcome: VeoAiToolOutcome,
    touched: string[],
  ) => Promise<void>;
  logger?: Pick<FastifyBaseLogger, "error">;
  /** Saves a confirm job's request as waiting; nothing else happens. */
  createPending: (
    actor: ToolActor,
    request: PendingActionDraft & { door: VeoAiDoor; action: string },
  ) => Promise<PendingActionAnswer>;
  /** This staff person's codes for these learners, made on first meeting. */
  codesFor: (
    staffId: string,
    learnerIds: readonly string[],
  ) => Promise<Map<string, string>>;
  /** 404 when the course does not exist, 403 when the actor may not manage it. */
  assertCanManage: (
    actor: ToolActor,
    courseId: string,
    permission: Permission,
  ) => Promise<void>;
}

const tooMany = (message: string) =>
  new AppError(429, "VEO_AI_TOOL_LIMIT", message);

/** Which limit, if any, the call is over. */
function limitError(counts: ToolCallCounts, kind: VeoAiToolKind) {
  if (counts.day >= TOOL_CALLS_PER_DAY)
    return tooMany(
      `Too many VeoAI tool calls: at most ${TOOL_CALLS_PER_DAY.toLocaleString("en")} in 24 hours. Try again in a few hours, as older calls drop out of the 24 hours.`,
    );
  if (counts.minute >= TOOL_CALLS_PER_MINUTE)
    return tooMany(
      `Too many VeoAI tool calls: at most ${TOOL_CALLS_PER_MINUTE} a minute. Wait a minute and try again.`,
    );
  if (kind !== "read" && counts.changes >= CHANGE_CALLS_PER_MINUTE)
    return tooMany(
      `Too many VeoAI changes: at most ${CHANGE_CALLS_PER_MINUTE} a minute. Wait a minute and try again.`,
    );
  return null;
}

/** A person's mistake (bad input, no right, too many calls) or ours. */
const outcomeOf = (error: unknown): VeoAiToolOutcome =>
  error instanceof AppError && error.statusCode < 500 ? "refused" : "failed";

/**
 * Runs one tool: input checked, the per-person limits, the course
 * permission, the tool, its output checked, then learner ids swapped for
 * codes and personal fields dropped (errors too). Every call that names a real tool leaves one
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
      door: tool.door,
      action: tool.action ?? null,
      kind: tool.kind,
      course_id: courseId,
      connection_id: actor.connectionId ?? null,
      via,
      outcome: "failed",
    },
    now,
  );
  const touched: string[] = courseId === null ? [] : [courseId];
  // The audit write never replaces the tool's own result or error.
  const finish = (outcome: VeoAiToolOutcome) =>
    deps.finishCall(claim.id, outcome, touched).catch((error: unknown) => {
      deps.logger?.error(
        { err: error, tool: tool.name },
        "VeoAI tool audit write failed",
      );
    });

  let output: unknown;
  const limited = limitError(claim, tool.kind);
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
    if (limited) {
      await finish("limited");
      throw limited;
    }

    if (courseId !== null)
      await deps.assertCanManage(actor, courseId, tool.permission);

    output = tool.output.parse(
      await tool.run(deps.services, actor, parsed.data, { via }),
    );
    touched.push(...(tool.touches?.(parsed.data, output) ?? []));
    // A confirm job only describes the action; the runner saves it as waiting.
    if (tool.kind === "confirm") {
      const answer = await deps.createPending(actor, {
        door: tool.door,
        action: tool.action ?? tool.name,
        ...pendingActionDraftSchema.parse(output),
      });
      touched.push(answer.confirmId);
      output = answer;
    }
    output = await toLearnerCodes(output, (ids) =>
      deps.codesFor(actor.id, ids),
    );
  } catch (error) {
    if (error !== limited) await finish(outcomeOf(error));
    throw safeError(error);
  }
  await finish("ok");
  return tool.untrusted && via === "mcp"
    ? { data: output, note: VEO_AI_DATA_NOTE }
    : output;
}
