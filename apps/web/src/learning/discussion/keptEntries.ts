import type { LessonDiscussionItem } from "@veolms/contracts";
import {
  getClientEntityId,
  getServerEntityId,
  isClientEntityId,
  type LearningNoteCacheItem,
  type LearningThreadEntity,
} from "../../services/learning-interactions/interaction-entities";
import { optimisticEditCoordinator } from "../../services/learning-interactions/optimistic-edit-coordinator";
import type { Comment } from "../CommentCard";
import {
  adaptLearningNoteToComment,
  formatRelativeTime,
} from "../learning-notes.adapter";
import {
  adaptLearningThreadToComment,
  isCommentOrQaThread,
} from "../learning-threads.adapter";
import {
  adaptUnifiedDiscussionItem,
  withSourceAwareIdentity,
} from "../unified-discussions.adapter";
import { keepBySource } from "./keepBySource";

/**
 * The entries a lesson's cards draw, made from what the lists hold. Each is
 * kept for as long as what it was made from stands, so that a card whose
 * thread or note has not changed is given the same entry at the next
 * render and is not drawn again.
 *
 * Why: the entries were all made anew on every render of the discussion
 * (each letter typed in the comment box or the search, each second of a
 * playing lesson), the text of every comment read through again each time,
 * and every card on the page drawn again for an entry equal to the last.
 *
 * What an entry is made from, all of it given to the functions below:
 * - the thread or note itself. The lists replace one that changes (a like,
 *   a reply, an edit, a pin, what this tab has not sent yet), so the same
 *   object is the same thread.
 * - `shownTime`, its "3 minutes ago" as of this render: the entry is made
 *   anew the moment that reads differently.
 * - the viewer's name, picture and id, which a note's entry takes.
 * - the replies a search found in a thread.
 */

/** `entry` saying `shownTime`, which it nearly always does already. */
function withShownTime(entry: Comment, shownTime: string): Comment {
  return entry.time === shownTime ? entry : { ...entry, time: shownTime };
}

/**
 * Whether an edit of the entry is on its way to the server. A card asks
 * that itself on each render (`isEditing` in CommentCard) and is told of
 * nothing when the answer changes, so the entry is made anew then, and
 * the card drawn with it.
 */
function isBeingSaved(entry: Comment): boolean {
  return optimisticEditCoordinator.isEditing(
    entry.entryKind === "note" ? "note" : "thread",
    getClientEntityId(entry),
  );
}

/** A thread this page holds. */
const keptThreadEntry = keepBySource(
  (
    thread: LearningThreadEntity,
    shownTime: string,
    matchedReplyIds: readonly string[] | undefined,
  ): Comment => {
    const adapted = withShownTime(
      adaptLearningThreadToComment(thread),
      shownTime,
    );
    const serverId = getServerEntityId(thread);
    if (!serverId) return adapted;
    const identified = withSourceAwareIdentity(adapted, "thread", serverId);
    return matchedReplyIds
      ? { ...identified, searchMatchedReplyIds: matchedReplyIds }
      : identified;
  },
  isBeingSaved,
);

/** A note this page holds. */
const keptNoteEntry = keepBySource(
  (
    note: LearningNoteCacheItem,
    shownTime: string,
    viewerName: string,
    viewerAvatar: string,
    viewerId: string | undefined,
  ): Comment => {
    const adapted = withShownTime(
      adaptLearningNoteToComment(note, viewerName, viewerAvatar, viewerId),
      shownTime,
    );
    const serverId = getServerEntityId(note);
    return serverId
      ? withSourceAwareIdentity(adapted, "note", serverId)
      : adapted;
  },
  isBeingSaved,
);

/** The note a link points at, fetched on its own. */
const keptLinkedNoteEntry = keepBySource(
  (
    note: LearningNoteCacheItem,
    shownTime: string,
    viewerName: string,
    viewerAvatar: string,
    viewerId: string | undefined,
  ): Comment =>
    withSourceAwareIdentity(
      withShownTime(
        adaptLearningNoteToComment(note, viewerName, viewerAvatar, viewerId),
        shownTime,
      ),
      "note",
      note.id,
    ),
  isBeingSaved,
);

/** An entry of the lesson's feed that this page does not hold yet. */
const keptFeedEntry = keepBySource(
  (
    item: LessonDiscussionItem,
    shownTime: string,
    viewerName: string,
    viewerAvatar: string,
    viewerId: string | undefined,
  ): Comment =>
    withShownTime(
      adaptUnifiedDiscussionItem(item, viewerName, viewerAvatar, viewerId),
      shownTime,
    ),
  isBeingSaved,
);

type FeedNoteItem = Extract<LessonDiscussionItem, { sourceType: "note" }>;
type FeedThreadItem = Extract<LessonDiscussionItem, { sourceType: "thread" }>;

/** The feed's notes and threads apart, and how to find one among them. */
export interface FeedIndex {
  noteItems: readonly FeedNoteItem[];
  threadItems: readonly FeedThreadItem[];
  noteIdentities: ReadonlySet<string>;
  threadIdentities: ReadonlySet<string>;
  /**
   * The replies a search found, per thread, from the feed. A thread this
   * page already holds is shown from its own copy, which does not have them.
   */
  searchMatchedReplies: ReadonlyMap<string, readonly string[]>;
}

/** Worked out once per answer of the feed, not at every render. */
export function indexFeed(items: readonly LessonDiscussionItem[]): FeedIndex {
  const noteItems: FeedNoteItem[] = [];
  const threadItems: FeedThreadItem[] = [];
  const noteIdentities = new Set<string>();
  const threadIdentities = new Set<string>();
  const searchMatchedReplies = new Map<string, readonly string[]>();
  for (const item of items) {
    if (item.sourceType === "note") {
      noteItems.push(item);
      noteIdentities.add(item.identity);
    } else if (item.sourceType === "thread") {
      threadItems.push(item);
      threadIdentities.add(item.identity);
      if (item.searchMatchedReplyIds?.length) {
        searchMatchedReplies.set(item.entityId, item.searchMatchedReplyIds);
      }
    }
  }
  return {
    noteItems,
    threadItems,
    noteIdentities,
    threadIdentities,
    searchMatchedReplies,
  };
}

/**
 * The lesson's notes as entries: those this page holds, then those only
 * the feed has, with the note a link points at before them all.
 *
 * Cheap enough to be asked for on every render: each entry is looked up,
 * and made only when its note has changed.
 */
export function listNoteEntries(
  notes: readonly LearningNoteCacheItem[],
  feed: FeedIndex,
  linkedNote: LearningNoteCacheItem | null | undefined,
  viewerName: string,
  viewerAvatar: string,
  viewerId: string | undefined,
): Comment[] {
  const entries: Comment[] = [];
  // The notes shown from this page's own copy: the feed's copy of one of
  // them is left out. Looked up in a set, not searched for once per note
  // of the feed.
  const ownServerIds = new Set<string>();
  for (const note of notes) {
    const serverId = getServerEntityId(note);
    if (
      serverId &&
      !isClientEntityId(getClientEntityId(note)) &&
      !feed.noteIdentities.has(`note:${serverId}`)
    ) {
      continue;
    }
    const entry = keptNoteEntry(
      note,
      formatRelativeTime(note.createdAt),
      viewerName,
      viewerAvatar,
      viewerId,
    );
    entries.push(entry);
    const entryServerId = getServerEntityId(entry);
    if (entryServerId !== undefined) ownServerIds.add(entryServerId);
  }
  for (const item of feed.noteItems) {
    if (ownServerIds.has(item.entityId)) continue;
    entries.push(
      keptFeedEntry(
        item,
        formatRelativeTime(item.note.createdAt),
        viewerName,
        viewerAvatar,
        viewerId,
      ),
    );
  }
  if (!linkedNote) return entries;

  return [
    keptLinkedNoteEntry(
      linkedNote,
      formatRelativeTime(linkedNote.createdAt),
      viewerName,
      viewerAvatar,
      viewerId,
    ),
    ...entries.filter((entry) => getServerEntityId(entry) !== linkedNote.id),
  ];
}

/**
 * The lesson's comments and questions as entries: those this page holds,
 * then those only the feed has. On every render, as the notes.
 */
export function listThreadEntries(
  threads: readonly LearningThreadEntity[],
  feed: FeedIndex,
  viewerName: string,
  viewerAvatar: string,
  viewerId: string | undefined,
): Comment[] {
  const entries: Comment[] = [];
  // As for the notes. Searched for once per thread of the feed, a lesson's
  // 3,000 comments were compared 4.5 million times at every render.
  const ownServerIds = new Set<string>();
  for (const thread of threads) {
    if (!isCommentOrQaThread(thread)) continue;
    const serverId = getServerEntityId(thread);
    if (
      serverId &&
      !isClientEntityId(getClientEntityId(thread)) &&
      !feed.threadIdentities.has(`thread:${serverId}`)
    ) {
      continue;
    }
    const entry = keptThreadEntry(
      thread,
      formatRelativeTime(thread.createdAt),
      serverId ? feed.searchMatchedReplies.get(serverId) : undefined,
    );
    entries.push(entry);
    const entryServerId = getServerEntityId(entry);
    if (entryServerId !== undefined) ownServerIds.add(entryServerId);
  }
  for (const item of feed.threadItems) {
    if (ownServerIds.has(item.entityId)) continue;
    entries.push(
      keptFeedEntry(
        item,
        formatRelativeTime(item.thread.createdAt),
        viewerName,
        viewerAvatar,
        viewerId,
      ),
    );
  }
  return entries;
}
