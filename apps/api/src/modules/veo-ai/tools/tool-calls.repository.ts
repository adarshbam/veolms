import type { DatabaseExecutor } from "@veolms/database";
import type { ToolCallRow } from "./registry.ts";

export async function countCallsSince(
  database: DatabaseExecutor,
  userId: string,
  since: Date,
): Promise<number> {
  const row = await database
    .selectFrom("veo_ai_tool_calls")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("user_id", "=", userId)
    .where("created_at", ">", since)
    .executeTakeFirst();
  return Number(row?.count ?? 0);
}

export async function recordCall(
  database: DatabaseExecutor,
  row: ToolCallRow,
): Promise<void> {
  await database.insertInto("veo_ai_tool_calls").values(row).execute();
}
