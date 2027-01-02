// Run: node --test apps/web/src/courses/course-editor/lessonPositions.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { lessonPositions } from "./lessonPositions.ts";

const section = (...ids: string[]) => ({ lessons: ids.map((id) => ({ id })) });

/** The place the editor asked for before: a search of the whole list. */
const searched = (sections: { lessons: { id: string }[] }[], id: string) =>
  sections.flatMap((item) => item.lessons).findIndex((item) => item.id === id) +
  1;

await test("lessons count on from one section into the next", () => {
  const positions = lessonPositions([section("a", "b"), section("c")]);
  assert.deepEqual(
    [...positions],
    [
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ],
  );
});

await test("an empty section takes no place", () => {
  const positions = lessonPositions([section("a"), section(), section("b")]);
  assert.equal(positions.get("b"), 2);
});

await test("no sections, no places", () => {
  assert.equal(lessonPositions([]).size, 0);
  assert.equal(lessonPositions([]).get("a"), undefined);
});

await test("every place is the one a search of the whole list gives", () => {
  const sections = Array.from({ length: 60 }, (_, s) =>
    section(...Array.from({ length: 25 }, (_, l) => `lesson-${s}-${l}`)),
  );
  // The same id twice: the search finds the first, and so must the pass.
  sections[7]!.lessons.push({ id: "lesson-2-3" });
  const positions = lessonPositions(sections);
  for (const item of sections.flatMap((one) => one.lessons)) {
    assert.equal(positions.get(item.id), searched(sections, item.id));
  }
  assert.equal(positions.get("lesson-59-24"), 1501);
});
