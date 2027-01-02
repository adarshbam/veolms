// Run: node --test apps/web/src/shell/modalDialogMark.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { canChangeModalDialogs } from "./modalDialogMark.ts";

/** A node that is only known by name; `dialog` ones count as modal dialogs. */
const node = (name: string) => ({ name }) as unknown as Node;
const holds = (candidate: Node) =>
  (candidate as unknown as { name: string }).name === "dialog";
const list = (...nodes: Node[]) => nodes as unknown as NodeList;
const change = (added: Node[], removed: Node[] = []) => ({
  type: "childList" as const,
  addedNodes: list(...added),
  removedNodes: list(...removed),
});

test("a row or a comment added leaves the answer as it was", () => {
  assert.equal(
    canChangeModalDialogs([change([node("row"), node("comment")])], holds),
    false,
  );
});

test("a dialog added can change it", () => {
  assert.equal(
    canChangeModalDialogs([change([node("row"), node("dialog")])], holds),
    true,
  );
});

test("a dialog taken away can change it", () => {
  assert.equal(
    canChangeModalDialogs([change([], [node("dialog")])], holds),
    true,
  );
});

test("a watched attribute that changed can change it", () => {
  assert.equal(
    canChangeModalDialogs(
      [{ type: "attributes", addedNodes: list(), removedNodes: list() }],
      holds,
    ),
    true,
  );
});

test("no changes, no change", () => {
  assert.equal(canChangeModalDialogs([], holds), false);
});
