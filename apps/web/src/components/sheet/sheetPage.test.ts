// Run: node --test apps/web/src/components/sheet/sheetPage.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { coversBox } from "./sheetPage.ts";

const box = (top: number, left: number, bottom: number, right: number) => ({
  top,
  left,
  bottom,
  right,
});
/** A phone's Lessons sheet: from under the video to the foot of the screen. */
const sheet = box(190, 0, 740, 360);

test("all that shows lies under the sheet", () => {
  assert.equal(coversBox(sheet, box(203, 0, 740, 360)), true);
  assert.equal(coversBox(sheet, box(190, 0, 740, 360)), true);
});

test("the page shows above, below or beside the sheet", () => {
  assert.equal(coversBox(sheet, box(120, 0, 740, 360)), false);
  assert.equal(coversBox(box(190, 0, 600, 360), box(203, 0, 740, 360)), false);
  assert.equal(coversBox(box(190, 40, 740, 360), box(203, 0, 740, 360)), false);
  assert.equal(coversBox(box(190, 0, 740, 300), box(203, 0, 740, 360)), false);
});

test("a part with nothing to see is not covered", () => {
  assert.equal(coversBox(sheet, box(740, 0, 740, 360)), false);
  assert.equal(coversBox(sheet, box(203, 0, 740, 0)), false);
});

test("the page shows beside a rounded corner, as far down as it reaches", () => {
  // Level with the sheet's top edge a 16px corner leaves 16px open.
  assert.equal(coversBox(sheet, box(190, 0, 740, 360), 16), false);
  // 13px below it the corner leaves a third of a pixel.
  assert.equal(coversBox(sheet, box(203, 0, 740, 360), 16), true);
  // Below the corner nothing is open.
  assert.equal(coversBox(sheet, box(206, 0, 740, 360), 16), true);
  // A part that keeps clear of the corners is covered from the top edge on.
  assert.equal(coversBox(sheet, box(190, 16, 740, 344), 16), true);
});
