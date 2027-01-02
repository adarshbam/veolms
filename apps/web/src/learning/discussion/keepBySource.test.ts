// Run: node --test apps/web/src/learning/discussion/keepBySource.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepBySource, sameItems } from "./keepBySource.ts";

type Thread = { id: string; likes: number };
type Entry = { id: string; likes: number; time: string; viewer: string };

const toEntry = (thread: Thread, time: string, viewer: string): Entry => ({
  id: thread.id,
  likes: thread.likes,
  time,
  viewer,
});

await test("the same items in the same order", () => {
  const a = {};
  const b = {};
  assert.equal(sameItems([], []), true);
  assert.equal(sameItems([a, b], [a, b]), true);
  assert.equal(sameItems([a, b], [b, a]), false);
  assert.equal(sameItems([a], [a, b]), false);
  assert.equal(sameItems([a], [{}]), false);
  assert.equal(
    sameItems([Number.NaN, undefined], [Number.NaN, undefined]),
    true,
  );
  assert.equal(sameItems([undefined], [null]), false);
});

await test("the same source and arguments give the very same thing", () => {
  let made = 0;
  const entryOf = keepBySource(
    (thread: Thread, time: string, viewer: string) => {
      made += 1;
      return toEntry(thread, time, viewer);
    },
  );
  const thread = { id: "a", likes: 1 };
  const first = entryOf(thread, "Just now", "asha");
  assert.equal(entryOf(thread, "Just now", "asha"), first);
  assert.equal(made, 1);
});

await test("a replaced source is made anew, equal or not", () => {
  const entryOf = keepBySource(toEntry);
  const thread = { id: "a", likes: 1 };
  const first = entryOf(thread, "Just now", "asha");
  // A like replaces the cache entry.
  const liked = entryOf({ ...thread, likes: 2 }, "Just now", "asha");
  assert.notEqual(liked, first);
  assert.equal(liked.likes, 2);
  // An equal copy is another object too: it is not looked into.
  assert.notEqual(entryOf({ ...thread }, "Just now", "asha"), first);
  // The first source still has its own.
  assert.equal(entryOf(thread, "Just now", "asha"), first);
});

await test("a changed argument makes it anew, and only the last is kept", () => {
  const entryOf = keepBySource(toEntry);
  const thread = { id: "a", likes: 1 };
  const first = entryOf(thread, "Just now", "asha");
  const later = entryOf(thread, "1 minute ago", "asha");
  assert.notEqual(later, first);
  assert.equal(later.time, "1 minute ago");
  assert.equal(entryOf(thread, "1 minute ago", "asha"), later);
  const other = entryOf(thread, "1 minute ago", "ravi");
  assert.equal(other.viewer, "ravi");
  // Back to an earlier argument: made again, never the old one.
  const again = entryOf(thread, "Just now", "asha");
  assert.notEqual(again, first);
  assert.deepEqual(again, first);
});

await test("each source has its own", () => {
  const entryOf = keepBySource(toEntry);
  const a = { id: "a", likes: 0 };
  const b = { id: "b", likes: 0 };
  const entryA = entryOf(a, "Just now", "asha");
  const entryB = entryOf(b, "Just now", "asha");
  assert.notEqual(entryA, entryB);
  assert.equal(entryOf(a, "Just now", "asha"), entryA);
  assert.equal(entryOf(b, "Just now", "asha"), entryB);
});

await test("a changed mark makes it anew", () => {
  const editing = new Set<string>();
  const entryOf = keepBySource(toEntry, (entry) => editing.has(entry.id));
  const a = { id: "a", likes: 0 };
  const b = { id: "b", likes: 0 };
  const firstA = entryOf(a, "Just now", "asha");
  const firstB = entryOf(b, "Just now", "asha");
  assert.equal(entryOf(a, "Just now", "asha"), firstA);

  editing.add("a");
  const editedA = entryOf(a, "Just now", "asha");
  assert.notEqual(editedA, firstA);
  assert.deepEqual(editedA, firstA);
  // The other entry is not touched by it.
  assert.equal(entryOf(b, "Just now", "asha"), firstB);
  assert.equal(entryOf(a, "Just now", "asha"), editedA);

  editing.delete("a");
  assert.notEqual(entryOf(a, "Just now", "asha"), editedA);
});
