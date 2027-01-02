import type { DatabaseExecutor } from "@veolms/database";
import { sql } from "kysely";
import { httpError } from "../../../../lib/errors.ts";
import { exactCursorTimestamp } from "../../../../lib/keyset.ts";
import { getAcademyId } from "../../../auth/index.ts";
import { createDiscussionRepository } from "./discussion.repository.ts";
import {
  fuzzyMatchesAny,
  termFromContainsPattern,
} from "../../../../lib/fuzzy-search.ts";

const discussionRepo = createDiscussionRepository();

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

// Lives in lib/ so the searches outside Discussions (notifications,
// students) can use it without importing this feature's internals.
export { containsPattern } from "../../../../lib/like-pattern.ts";

export interface DiscussionListCursor {
  id: string;
  createdAt: Date;
  updatedAt?: Date;
  repliesCount?: number;
  engagement?: number;
  isAccepted?: boolean;
  sort?: string;
}

/**
 * Underscore emphasis, "_so_" or "__so__", becomes "so". As in Markdown,
 * underscores inside a word are part of it (`my_file_name`), and here so are
 * those of a username ("@john_doe", "@_john_"): without them it names nobody,
 * or someone else.
 *
 * A mark is one or two underscores standing alone. It opens after anything
 * but a letter, a digit or "@" and before a character that is no space; it
 * closes after such a character and before anything but a letter or a digit.
 * The words are the shortest that end at a closing mark of the same length,
 * on one line and at most 1,001 characters long (an emoji counts as one).
 *
 * Read in one pass: a pattern looked 1,000 characters ahead again for every
 * mark that is never closed, a quarter of a second for a long post of them.
 */
export function withoutUnderscoreEmphasis(text: string): string {
  if (!text.includes("_")) return text;
  const opens: { at: number; size: 1 | 2 }[] = [];
  const closes: [number[], number[]] = [[], []];
  for (let at = text.indexOf("_"); at !== -1; at = text.indexOf("_", at)) {
    let end = at + 1;
    while (text[end] === "_") end++;
    const size = end - at;
    if (size === 1 || size === 2) {
      const after = text.slice(end, end + 2);
      if (
        after &&
        !/^[\s_]/u.test(after) &&
        !/[\p{L}\p{N}_@]$/u.test(text.slice(Math.max(0, at - 2), at))
      ) {
        opens.push({ at, size });
      }
      if (
        at > 0 &&
        !/\s/u.test(text[at - 1]!) &&
        !/^[\p{L}\p{N}_]/u.test(after)
      ) {
        closes[size - 1]!.push(at);
      }
    }
    at = end;
  }

  // How many two-part characters (emoji) end before each place; made once,
  // and only for a text with words long enough to need the count.
  let pairs: Int32Array | null = null;
  const pairsBefore = (index: number) => {
    if (!pairs) {
      pairs = new Int32Array(text.length + 1);
      for (let i = 1; i < text.length; i++) {
        const isPair =
          (text.charCodeAt(i) & 0xfc00) === 0xdc00 &&
          (text.charCodeAt(i - 1) & 0xfc00) === 0xd800;
        pairs[i + 1] = pairs[i]! + (isPair ? 1 : 0);
      }
    }
    return pairs[index]!;
  };

  let kept = "";
  let done = 0;
  let lineEnd = -1;
  const next = [0, 0];
  for (const { at, size } of opens) {
    if (at < done) continue;
    const words = at + size;
    const ends = closes[size - 1]!;
    let n = next[size - 1]!;
    while (n < ends.length && ends[n]! <= words) n++;
    next[size - 1] = n;
    if (n === ends.length) continue;
    const close = ends[n]!;
    if (lineEnd < words) {
      lineEnd = text.indexOf("\n", words);
      if (lineEnd === -1) lineEnd = text.length;
    }
    if (close > lineEnd) continue;
    // Counted as the pattern did: an emoji is one character, not two.
    if (
      close - words > 1001 &&
      close - words - (pairsBefore(close) - pairsBefore(words)) > 1001
    ) {
      continue;
    }
    kept += text.slice(done, at) + text.slice(words, close);
    done = close + size;
  }
  return kept + text.slice(done);
}

/**
 * `[label](target)` becomes `label`, for each `opening` ("[label](") whose
 * ")" comes within 2,000 characters. The ")" is looked for once, not again
 * for every opening, so 25,000 openings without one cost no more than one.
 */
function keepLabels(text: string, opening: RegExp): string {
  let kept = "";
  let done = 0;
  let close = -1;
  for (const found of text.matchAll(opening)) {
    const target = found.index + found[0].length;
    // Inside a target already taken: "[a]([b](c)" keeps "a".
    if (found.index < done) continue;
    if (close < target) close = text.indexOf(")", target);
    if (close === -1) break;
    if (close - target > 2000) continue;
    kept += text.slice(done, found.index) + found[1];
    done = close + 1;
  }
  return kept + text.slice(done);
}

/**
 * Discussion text parsing and serialization utilities
 */
export function extractPlainText(content: string): string {
  if (!content) return "";

  // Notes run to 100k characters: the tags stop at the next opening bracket
  // and the links look for their ")" once, so a run of them is not read
  // over and over.
  const tagless = content.replace(/<[^<>]*>/g, " ");
  const pictureless = keepLabels(tagless, /!\[([^[\]]*)\]\(/g);
  const starless = keepLabels(pictureless, /\[([^[\]]+)\]\(/g)
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1");
  return withoutUnderscoreEmphasis(starless)
    .replace(/^>\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function encodeCursor(payload: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(payload)).toString("base64url");
}

export function decodeCursor<T = Record<string, unknown>>(
  cursor: string,
): T | null {
  try {
    const raw = Buffer.from(cursor, "base64url").toString("utf-8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function normalizeThreadSort(sort?: string): string {
  if (sort === "oldest") return "oldest";
  if (sort === "activity") return "activity";
  if (sort === "replies") return "replies";
  if (sort === "popular" || sort === "highest_engagement") return "popular";
  return "latest";
}

export function decodeDiscussionCursor(
  value: string | undefined,
): DiscussionListCursor | undefined {
  if (!value) return undefined;
  const parsed = decodeCursor<Record<string, unknown>>(value);
  if (
    !parsed ||
    typeof parsed.id !== "string" ||
    !UUID_RE.test(parsed.id) ||
    typeof parsed.createdAt !== "string"
  ) {
    throw httpError(400, "INVALID_CURSOR", "The pagination cursor is invalid.");
  }
  const createdAt = new Date(parsed.createdAt);
  if (Number.isNaN(createdAt.getTime())) {
    throw httpError(400, "INVALID_CURSOR", "The pagination cursor is invalid.");
  }
  const cursor: DiscussionListCursor = { id: parsed.id, createdAt };
  if (typeof parsed.sort === "string") cursor.sort = parsed.sort;
  if (
    typeof parsed.createdAt === "string" &&
    typeof parsed.updatedAt === "string"
  ) {
    const updatedAt = new Date(parsed.updatedAt);
    if (!Number.isNaN(updatedAt.getTime())) cursor.updatedAt = updatedAt;
  }
  if (typeof parsed.repliesCount === "number") {
    cursor.repliesCount = parsed.repliesCount;
  }
  if (typeof parsed.engagement === "number") {
    cursor.engagement = parsed.engagement;
  }
  if (typeof parsed.isAccepted === "boolean") {
    cursor.isAccepted = parsed.isAccepted;
  }
  return cursor;
}

export function encodeDiscussionCursor(cursor: DiscussionListCursor): string {
  return encodeCursor({
    id: cursor.id,
    createdAt: cursor.createdAt.toISOString(),
    ...(cursor.updatedAt ? { updatedAt: cursor.updatedAt.toISOString() } : {}),
    ...(cursor.repliesCount !== undefined
      ? { repliesCount: cursor.repliesCount }
      : {}),
    ...(cursor.engagement !== undefined
      ? { engagement: cursor.engagement }
      : {}),
    ...(cursor.isAccepted !== undefined
      ? { isAccepted: cursor.isAccepted }
      : {}),
    ...(cursor.sort ? { sort: cursor.sort } : {}),
  });
}

export function takePage<T>(
  rows: T[],
  limit: number,
): { page: T[]; hasMore: boolean } {
  const hasMore = rows.length > limit;
  return { page: hasMore ? rows.slice(0, limit) : rows, hasMore };
}

export function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/** `table` is the table behind `alias`: the cursor row is read back from it. */
export function createdAtIdDescSql(
  alias: string,
  cursor: DiscussionListCursor,
  table: string,
) {
  const boundary = exactCursorTimestamp(
    [table],
    "created_at",
    cursor.id,
    cursor.createdAt,
  );
  return sql<boolean>`(
    ${sql.raw(`${alias}.created_at`)} < ${boundary}
    or (
      ${sql.raw(`${alias}.created_at`)} = ${boundary}
      and ${sql.raw(`${alias}.id`)} < ${cursor.id}::uuid
    )
  )`;
}

/** Oldest first: rows that come after the cursor row, going forward in time. */
export function createdAtIdAscSql(
  alias: string,
  cursor: DiscussionListCursor,
  table: string,
) {
  const boundary = exactCursorTimestamp(
    [table],
    "created_at",
    cursor.id,
    cursor.createdAt,
  );
  return sql<boolean>`(
    ${sql.raw(`${alias}.created_at`)} > ${boundary}
    or (
      ${sql.raw(`${alias}.created_at`)} = ${boundary}
      and ${sql.raw(`${alias}.id`)} > ${cursor.id}::uuid
    )
  )`;
}

export function updatedAtIdDescSql(
  alias: string,
  cursor: DiscussionListCursor,
  table: string,
) {
  if (!cursor.updatedAt) {
    throw httpError(400, "INVALID_CURSOR", "The pagination cursor is invalid.");
  }

  const boundary = exactCursorTimestamp(
    [table],
    "updated_at",
    cursor.id,
    cursor.updatedAt,
  );
  return sql<boolean>`(
    ${sql.raw(`${alias}.updated_at`)} < ${boundary}
    or (
      ${sql.raw(`${alias}.updated_at`)} = ${boundary}
      and ${sql.raw(`${alias}.id`)} < ${cursor.id}::uuid
    )
  )`;
}

/**
 * Whether someone on the team (any role but student: admin, instructor,
 * TA, the team role) has an active reply on the thread.
 */
export function teamRepliedSql(threadIdColumn: string) {
  return sql<boolean>`exists (
    select 1
    from learning_replies team_reply
    inner join user_roles on user_roles.user_id = team_reply.user_id
    inner join roles on roles.id = user_roles.role_id
    where team_reply.thread_id = ${sql.raw(threadIdColumn)}
      and team_reply.status = 'active'
      and lower(roles.name) <> 'student'
  )`;
}

export function authorRoleSql(userIdColumn: string) {
  return sql<string | null>`(
    select roles.name
    from user_roles
    inner join roles on roles.id = user_roles.role_id
    where user_roles.user_id = ${sql.raw(userIdColumn)}
    order by case roles.name
      when 'admin' then 0
      when 'instructor' then 1
      else 2
    end
    limit 1
  )`.as("authorRole");
}

export function mapAuthorRole(
  roleName?: string | null,
): "Student" | "Instructor" | "Admin" {
  const normalized = (roleName || "").toLowerCase();
  if (normalized === "admin") return "Admin";
  if (normalized === "instructor") return "Instructor";
  return "Student";
}

/**
 * The academy's id (one academy per installation, read from the shared
 * cache): discussion requests ask for it, often more than once.
 */
export async function resolveAcademyId(db: DatabaseExecutor): Promise<string> {
  const academyId = await getAcademyId(db);
  if (!academyId) {
    throw httpError(
      500,
      "ACADEMY_NOT_CONFIGURED",
      "Academy is not configured.",
    );
  }
  return academyId;
}

/**
 * A search pattern (containsPattern) matching the member whose id is in
 * `userIdColumn`: their display name or username. Active accounts only.
 *
 * Never their email: it is private, and a search that matched it let any
 * learner recover a classmate's address piece by piece (a term that is
 * part of the address returned that classmate's posts).
 */
export function authorMatchesSql(userIdColumn: string, pattern: string) {
  return sql<boolean>`exists (
    select 1 from users su
    where su.id = ${sql.ref(userIdColumn)}
      and su.is_deleted = false
      and (
        lower(su.display_name) like ${pattern}
        or lower(su.username) like ${pattern}
        or ${fuzzyMatchesAny(termFromContainsPattern(pattern), [
          sql.ref("su.display_name"),
          sql.ref("su.username"),
        ])}
      )
  )`;
}

/** Who is searching, and the courses whose every post they read as staff. */
export interface SearchViewer {
  userId?: string;
  staffCourseIds?: readonly string[] | "all";
}

/**
 * A thread about a coding question shows with its question only. Lists hold
 * it for nobody but the staff of its course.
 */
export function notAboutAQuestionSql(
  assignmentColumn: string,
  courseColumn: string,
  staffCourseIds: SearchViewer["staffCourseIds"],
) {
  if (staffCourseIds === "all") return sql<boolean>`true`;
  const none = sql<boolean>`${sql.raw(assignmentColumn)} is null`;
  if (!staffCourseIds?.length) return none;
  return sql<boolean>`(${none} or ${sql.raw(courseColumn)} in (${sql.join([...staffCourseIds])}))`;
}

/**
 * A reply a search may look at: on a question's thread only the searcher's
 * own, for the rest may hold code they are not to see.
 */
function searchableReplySql(viewer: SearchViewer) {
  return sql<boolean>`(
    sr.user_id = ${viewer.userId ?? null}
    or exists (
      select 1 from learning_threads q
      where q.id = sr.thread_id
        and ${notAboutAQuestionSql("q.question_assignment_id", "q.course_id", viewer.staffCourseIds)}
    )
  )`;
}

/**
 * The thread in `threadIdColumn` has a reply (at any depth) whose text, or
 * whose author's name or username, matches the pattern.
 */
export function threadRepliesMatchSql(
  threadIdColumn: string,
  pattern: string,
  viewer: SearchViewer,
) {
  return sql<boolean>`exists (
    select 1 from learning_replies sr
    left join users sru on sru.id = sr.user_id and sru.is_deleted = false
    where sr.thread_id = ${sql.ref(threadIdColumn)}
      and sr.status = 'active'
      and ${searchableReplySql(viewer)}
      and (
        lower(sr.plain_text) like ${pattern}
        or lower(coalesce(sru.display_name, '')) like ${pattern}
        or lower(coalesce(sru.username, '')) like ${pattern}
      )
  )`;
}

/**
 * For each thread, the first (oldest) active reply that matches the
 * pattern the same way `threadRepliesMatchSql` does: what to show on a
 * search result that was found by one of its replies.
 */
export async function findFirstMatchingReplies(
  db: DatabaseExecutor,
  threadIds: readonly string[],
  pattern: string,
  viewer: SearchViewer,
): Promise<
  Map<
    string,
    {
      id: string;
      authorName: string;
      authorUsername: string | null;
      plainText: string;
    }
  >
> {
  const matched = new Map<
    string,
    {
      id: string;
      authorName: string;
      authorUsername: string | null;
      plainText: string;
    }
  >();
  if (threadIds.length === 0) return matched;
  const result = await sql<{
    threadId: string;
    id: string;
    displayName: string | null;
    username: string | null;
    plainText: string;
  }>`
    select distinct on (sr.thread_id)
      sr.thread_id as "threadId",
      sr.id,
      sru.display_name as "displayName",
      sru.username,
      sr.plain_text as "plainText"
    from learning_replies sr
    left join users sru on sru.id = sr.user_id and sru.is_deleted = false
    where sr.thread_id in (${sql.join(threadIds.map((id) => sql`${id}`))})
      and sr.status = 'active'
      and ${searchableReplySql(viewer)}
      and (
        lower(sr.plain_text) like ${pattern}
        or lower(coalesce(sru.display_name, '')) like ${pattern}
        or lower(coalesce(sru.username, '')) like ${pattern}
      )
    order by sr.thread_id, sr.created_at, sr.id
  `.execute(db);
  for (const row of result.rows) {
    matched.set(row.threadId, {
      id: row.id,
      authorName: row.displayName?.trim() || row.username?.trim() || "Someone",
      authorUsername: row.username?.trim() || null,
      plainText: row.plainText,
    });
  }
  return matched;
}
