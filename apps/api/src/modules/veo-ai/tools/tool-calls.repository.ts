import type { Database, DatabaseExecutor } from "@veolms/database";
import { sql, type Kysely } from "kysely";
import type { VeoAiToolOutcome } from "@veolms/contracts";
import type { ToolCallRow } from "./registry.ts";

/**
 * Writes a call's audit row and counts the person's calls since `since`
 * before it, under a per-person lock: calls sent at once queue here, so
 * each sees the ones before it and none slips past the limit.
 */
export async function claimCall(
  database: Kysely<Database>,
  row: ToolCallRow,
  since: Date,
): Promise<{ id: string; before: number }> {
  return await database.transaction().execute(async (trx) => {
    await sql`select pg_advisory_xact_lock(hashtext(${`veolms:veo-ai-tool-calls:${row.user_id}`}))`.execute(
      trx,
    );
    const counted = await trx
      .selectFrom("veo_ai_tool_calls")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .where("user_id", "=", row.user_id)
      .where("created_at", ">", since)
      .executeTakeFirst();
    const inserted = await trx
      .insertInto("veo_ai_tool_calls")
      .values(row)
      .returning("id")
      .executeTakeFirstOrThrow();
    return { id: inserted.id, before: Number(counted?.count ?? 0) };
  });
}

export async function finishCall(
  database: DatabaseExecutor,
  id: string,
  outcome: VeoAiToolOutcome,
): Promise<void> {
  await database
    .updateTable("veo_ai_tool_calls")
    .set({ outcome })
    .where("id", "=", id)
    .execute();
}
