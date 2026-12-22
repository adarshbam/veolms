import type { DatabaseExecutor } from "@veolms/database";
import { newLearnerCode } from "./learner-codes.ts";

/**
 * This staff person's codes for these learners; a learner met for the first
 * time gets a new one. Calls at once for the same pair keep the first code
 * (on conflict do nothing, then read); a code already used by this person
 * for someone else is drawn again.
 */
export async function codesFor(
  database: DatabaseExecutor,
  staffId: string,
  learnerIds: readonly string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(learnerIds)];
  const codes = new Map<string, string>();
  if (ids.length === 0) return codes;
  const read = async (wanted: string[]) => {
    const rows = await database
      .selectFrom("learner_codes")
      .select(["learner_id", "code"])
      .where("staff_id", "=", staffId)
      .where("learner_id", "in", wanted)
      .execute();
    for (const row of rows) codes.set(row.learner_id, row.code);
  };
  await read(ids);
  // 32^6 codes: a draw that hits an earlier code is rare; three tries is plenty.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const missing = ids.filter((id) => !codes.has(id));
    if (missing.length === 0) break;
    await database
      .insertInto("learner_codes")
      .values(
        missing.map((learnerId) => ({
          staff_id: staffId,
          learner_id: learnerId,
          code: newLearnerCode(),
        })),
      )
      .onConflict((conflict) => conflict.doNothing())
      .execute();
    await read(missing);
  }
  return codes;
}

/** The learner behind this staff person's code, or null. */
export async function learnerOf(
  database: DatabaseExecutor,
  staffId: string,
  code: string,
): Promise<string | null> {
  const row = await database
    .selectFrom("learner_codes")
    .select("learner_id")
    .where("staff_id", "=", staffId)
    .where("code", "=", code)
    .executeTakeFirst();
  return row?.learner_id ?? null;
}
