// Run: node --test apps/web/src/shell/scrollingCoverBox.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { scrollingCoverBox } from "./scrollingCoverBox.ts";

/** A scroller 1000 wide and 600 tall whose inner box starts at (300, 20). */
const scroller = {
  scrollerTop: 20,
  scrollerLeft: 300,
  visibleWidth: 1000,
  visibleHeight: 600,
};

await test("the cover is exactly what the scroller shows", () => {
  // The anchor lies inside 22px of top padding and 25px at the side.
  const box = scrollingCoverBox({
    ...scroller,
    anchorTop: 42,
    anchorLeft: 325,
  });
  assert.deepEqual(box, { top: -22, left: -25, width: 1000, height: 600 });
  // On the screen: from the scroller's own corner, and no taller than it.
  assert.equal(42 + box.top, scroller.scrollerTop);
  assert.equal(325 + box.left, scroller.scrollerLeft);
});

await test("an anchor at the scroller's very edge needs no shift", () => {
  const box = scrollingCoverBox({
    ...scroller,
    anchorTop: 20,
    anchorLeft: 300,
  });
  assert.deepEqual(box, { top: 0, left: 0, width: 1000, height: 600 });
});

await test("it is never taller than what shows, so the page gets no longer", () => {
  for (const anchorTop of [20, 31, 42]) {
    const box = scrollingCoverBox({ ...scroller, anchorTop, anchorLeft: 325 });
    const bottomOnScreen = anchorTop + box.top + box.height;
    assert.equal(bottomOnScreen, scroller.scrollerTop + scroller.visibleHeight);
  }
});
