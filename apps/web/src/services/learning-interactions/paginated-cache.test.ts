// Run: node --test apps/web/src/services/learning-interactions/paginated-cache.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { projectInfinitePages, projectItems } from "./paginated-cache.ts";

type Thread = { id: string; likes: number };
type Page = { threads: Thread[]; nextCursor: string | null };

const thread = (id: string, likes = 0): Thread => ({ id, likes });
const unchanged = (item: Thread) => item;
/** One more like on the thread with this id, as a local like would give. */
const liked = (id: string) => (item: Thread) =>
  item.id === id ? { ...item, likes: item.likes + 1 } : item;
const projectPage = (project: (item: Thread) => Thread) => (page: Page) => {
  const threads = projectItems(page.threads, project);
  return threads === page.threads ? page : { ...page, threads };
};

await test("items none of which changes are the array given", () => {
  const items = [thread("a"), thread("b")];
  assert.equal(projectItems(items, unchanged), items);
  const none: Thread[] = [];
  assert.equal(projectItems(none, unchanged), none);
});

await test("one changed item makes a new array that keeps the others", () => {
  const items = [thread("a"), thread("b", 2), thread("c")];
  const projected = projectItems(items, liked("b"));
  assert.notEqual(projected, items);
  assert.deepEqual(projected, [thread("a"), thread("b", 3), thread("c")]);
  assert.equal(projected[0], items[0]);
  assert.equal(projected[2], items[2]);
  // The array given is left as it was.
  assert.deepEqual(items, [thread("a"), thread("b", 2), thread("c")]);
});

await test("the first and the last item can be the changed one", () => {
  const items = [thread("a"), thread("b"), thread("c")];
  assert.deepEqual(projectItems(items, liked("a")), [
    thread("a", 1),
    thread("b"),
    thread("c"),
  ]);
  assert.deepEqual(projectItems(items, liked("c")), [
    thread("a"),
    thread("b"),
    thread("c", 1),
  ]);
});

await test("a list no page of which changes is the list given", () => {
  const data = {
    pages: [
      { threads: [thread("a")], nextCursor: "2" },
      { threads: [thread("b")], nextCursor: null },
    ] as Page[],
    pageParams: [null, "2"],
  };
  assert.equal(projectInfinitePages(data, projectPage(unchanged)), data);
});

await test("a change in one page keeps the other pages", () => {
  const data = {
    pages: [
      { threads: [thread("a")], nextCursor: "2" },
      { threads: [thread("b"), thread("c")], nextCursor: null },
    ] as Page[],
    pageParams: [null, "2"],
  };
  const projected = projectInfinitePages(data, projectPage(liked("c")));
  assert.notEqual(projected, data);
  assert.equal(projected.pageParams, data.pageParams);
  assert.equal(projected.pages[0], data.pages[0]);
  assert.notEqual(projected.pages[1], data.pages[1]);
  assert.equal(projected.pages[1]?.threads[0], data.pages[1]?.threads[0]);
  assert.deepEqual(projected.pages[1], {
    threads: [thread("b"), thread("c", 1)],
    nextCursor: null,
  });
});

await test("each render's projection is worked out afresh", () => {
  const data = {
    pages: [{ threads: [thread("a")], nextCursor: null }] as Page[],
    pageParams: [null],
  };
  // The like is there for one render and gone the next: nothing of the
  // first result may be kept for the second.
  const withLike = projectInfinitePages(data, projectPage(liked("a")));
  assert.equal(withLike.pages[0]?.threads[0]?.likes, 1);
  assert.equal(projectInfinitePages(data, projectPage(unchanged)), data);
});
