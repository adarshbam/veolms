/**
 * Each lesson's place in the whole course, counted from 1 through the
 * sections in order, found in one pass.
 *
 * Asked for lesson by lesson (`flatMap` then `findIndex`), a course of 1,500
 * lessons built and searched its whole list 1,500 times at every render of
 * the curriculum editor.
 */
export function lessonPositions(
  sections: readonly { lessons: readonly { id: string }[] }[],
): Map<string, number> {
  const positions = new Map<string, number>();
  let position = 0;
  for (const section of sections) {
    for (const lesson of section.lessons) {
      position += 1;
      // The first lesson with an id keeps its place: a search from the start
      // of the list finds that one.
      if (!positions.has(lesson.id)) positions.set(lesson.id, position);
    }
  }
  return positions;
}
