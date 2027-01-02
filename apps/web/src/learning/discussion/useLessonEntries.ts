import type {
  LearningNoteCacheItem,
  LearningThreadEntity,
} from "../../services/learning-interactions/interaction-entities";
import type { Comment } from "../CommentCard";
import {
  listNoteEntries,
  listThreadEntries,
  type FeedIndex,
} from "./keptEntries";
import { useSameList } from "./useSameList";

/**
 * The lesson's notes, and its comments and questions, as the entries the
 * cards draw; none while `enabled` is false.
 *
 * Put together on every render, not in a memo: an entry says how long ago
 * it was written, which moves on with no change to the lists. An entry
 * whose note or thread stands as it was is the one kept from before (see
 * keptEntries.ts), and a list of the same entries is the same list, so a
 * render that changes nothing gives the cards and the virtual list nothing
 * new.
 */
export function useLessonNoteEntries(
  enabled: boolean,
  notes: readonly LearningNoteCacheItem[],
  feed: FeedIndex,
  linkedNote: LearningNoteCacheItem | null | undefined,
  viewerName: string,
  viewerAvatar: string,
  viewerId: string | undefined,
): Comment[] {
  return useSameList(
    enabled
      ? listNoteEntries(
          notes,
          feed,
          linkedNote,
          viewerName,
          viewerAvatar,
          viewerId,
        )
      : [],
  );
}

export function useLessonThreadEntries(
  enabled: boolean,
  threads: readonly LearningThreadEntity[],
  feed: FeedIndex,
  viewerName: string,
  viewerAvatar: string,
  viewerId: string | undefined,
): Comment[] {
  return useSameList(
    enabled
      ? listThreadEntries(threads, feed, viewerName, viewerAvatar, viewerId)
      : [],
  );
}
