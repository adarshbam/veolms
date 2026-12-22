import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { AppError } from "../../../lib/errors.ts";
import {
  defineTool,
  runTool,
  TOOL_CALLS_PER_MINUTE,
  type ToolCallRow,
  type ToolRunnerDeps,
} from "./registry.ts";

const actor = { id: "11111111-1111-4111-8111-111111111111", roles: [] };
const COURSE = "22222222-2222-4222-8222-222222222222";

function setup(over: { allowed?: boolean; recent?: number } = {}) {
  const rows: ToolCallRow[] = [];
  const checked: string[] = [];
  let ran = 0;
  const outline = defineTool({
    name: "get_course_outline",
    kind: "read",
    door: "get_course_outline",
    ownership: { by: "registry" },
    input: z.strictObject({ courseId: z.uuid() }),
    output: z.object({ title: z.string() }),
    permission: "course.read",
    courseOf: (input) => input.courseId,
    run: async () => {
      ran += 1;
      return { title: "Node" };
    },
  });
  const deps: ToolRunnerDeps<unknown> = {
    tools: [outline],
    services: {},
    now: () => new Date("2026-12-22T10:00:00Z"),
    // The real claim counts and inserts under one lock; here nothing awaits between.
    claimCall: async (row) => {
      const before = (over.recent ?? 0) + rows.length;
      rows.push({ ...row });
      return { id: String(rows.length - 1), before };
    },
    finishCall: async (id, outcome) => {
      rows[Number(id)]!.outcome = outcome;
    },
    assertCanManage: async (_actor, courseId, permission) => {
      checked.push(`${courseId}:${permission}`);
      if (over.allowed === false)
        throw new AppError(403, "FORBIDDEN", "Unauthorized course access.");
    },
  };
  return { deps, rows, checked, ran: () => ran };
}

await test("a call that passes runs the tool and writes one ok row", async () => {
  const { deps, rows, checked } = setup();
  const output = await runTool(
    deps,
    actor,
    "get_course_outline",
    { courseId: COURSE },
    "app",
  );
  assert.deepEqual(output, { title: "Node" });
  assert.deepEqual(checked, [`${COURSE}:course.read`]);
  assert.deepEqual(rows, [
    {
      user_id: actor.id,
      tool: "get_course_outline",
      kind: "read",
      course_id: COURSE,
      via: "app",
      outcome: "ok",
    },
  ]);
});

await test("bad input is refused before any permission check", async () => {
  const { deps, rows, checked, ran } = setup();
  await assert.rejects(
    runTool(deps, actor, "get_course_outline", { courseId: "nope" }, "app"),
    (error: AppError) => error.statusCode === 400,
  );
  assert.deepEqual(checked, []);
  assert.equal(ran(), 0);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.outcome, "refused");
  assert.equal(rows[0]!.course_id, null);
});

await test("a refused permission writes a refused row and runs nothing", async () => {
  const { deps, rows, ran } = setup({ allowed: false });
  await assert.rejects(
    runTool(deps, actor, "get_course_outline", { courseId: COURSE }, "mcp"),
    (error: AppError) => error.statusCode === 403,
  );
  assert.equal(ran(), 0);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.outcome, "refused");
  assert.equal(rows[0]!.course_id, COURSE);
  assert.equal(rows[0]!.via, "mcp");
});

await test("the 31st call in a minute is refused with VEO_AI_TOOL_LIMIT (429)", async () => {
  assert.equal(TOOL_CALLS_PER_MINUTE, 30);
  const under = setup({ recent: TOOL_CALLS_PER_MINUTE - 1 });
  await runTool(
    under.deps,
    actor,
    "get_course_outline",
    { courseId: COURSE },
    "app",
  );
  assert.equal(under.ran(), 1);

  const over = setup({ recent: TOOL_CALLS_PER_MINUTE });
  await assert.rejects(
    runTool(
      over.deps,
      actor,
      "get_course_outline",
      { courseId: COURSE },
      "app",
    ),
    (error: AppError) =>
      error.statusCode === 429 &&
      error.code === "VEO_AI_TOOL_LIMIT" &&
      /minute/u.test(error.message),
  );
  assert.equal(over.ran(), 0);
  assert.equal(over.rows[0]!.outcome, "refused");
});

await test("an unknown tool is a 404", async () => {
  const { deps, rows } = setup();
  await assert.rejects(
    runTool(deps, actor, "drop_everything", {}, "app"),
    (error: AppError) =>
      error.statusCode === 404 && error.code === "VEO_AI_TOOL_NOT_FOUND",
  );
  assert.equal(rows.length, 0);
});

await test("a tool that throws writes a failed row; output not matching its schema fails too", async () => {
  const { deps, rows } = setup();
  deps.tools = [
    defineTool({
      name: "get_house_standard",
      kind: "read",
      door: "get_house_standard",
      ownership: { by: "registry" },
      input: z.strictObject({}),
      output: z.object({ title: z.string() }),
      permission: "course.read",
      courseOf: () => null,
      run: async () => {
        throw new Error("database down");
      },
    }),
    defineTool({
      name: "list_my_courses",
      kind: "read",
      door: "list_my_courses",
      ownership: { by: "registry" },
      input: z.strictObject({}),
      output: z.object({ title: z.string() }),
      permission: "course.read",
      courseOf: () => null,
      run: async () => ({ title: 3 }) as unknown as { title: string },
    }),
  ];
  await assert.rejects(
    runTool(deps, actor, "get_house_standard", {}, "app"),
    /database down/u,
  );
  await assert.rejects(runTool(deps, actor, "list_my_courses", {}, "app"));
  assert.deepEqual(
    rows.map((row) => row.outcome),
    ["failed", "failed"],
  );
});

await test("calls sent at once claim their place first: only the limit runs", async () => {
  const { deps, ran } = setup();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const tool = deps.tools[0]!;
  deps.tools = [
    {
      ...tool,
      run: async (...args) => {
        await gate;
        return tool.run(...args);
      },
    },
  ];
  const settled = Promise.allSettled(
    Array.from({ length: 40 }, () =>
      runTool(deps, actor, "get_course_outline", { courseId: COURSE }, "app"),
    ),
  );
  await new Promise((resolve) => setImmediate(resolve));
  release();
  const results = await settled;
  assert.equal(ran(), TOOL_CALLS_PER_MINUTE);
  assert.equal(
    results.filter((result) => result.status === "rejected").length,
    40 - TOOL_CALLS_PER_MINUTE,
  );
});

await test("a failed audit write never replaces the tool's own result or error", async () => {
  const { deps } = setup();
  deps.finishCall = async () => {
    throw new Error("audit down");
  };
  assert.deepEqual(
    await runTool(
      deps,
      actor,
      "get_course_outline",
      { courseId: COURSE },
      "app",
    ),
    { title: "Node" },
  );
  const refused = setup({ allowed: false });
  refused.deps.finishCall = deps.finishCall;
  await assert.rejects(
    runTool(
      refused.deps,
      actor,
      "get_course_outline",
      { courseId: COURSE },
      "app",
    ),
    (error: AppError) => error.statusCode === 403,
  );
});
