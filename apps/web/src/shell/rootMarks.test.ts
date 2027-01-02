// Run: node --test apps/web/src/shell/rootMarks.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { holdRootMark } from "./rootMarks.ts";

/** A root element that only keeps its attributes. */
function fakeRoot() {
  const attributes = new Map<string, string>();
  return {
    attributes,
    setAttribute(name: string, value: string) {
      attributes.set(name, value);
    },
    removeAttribute(name: string) {
      attributes.delete(name);
    },
  };
}

test("the mark is on the root until it is let go", () => {
  const root = fakeRoot();
  const release = holdRootMark("data-one", "true", root);
  assert.equal(root.attributes.get("data-one"), "true");
  release();
  assert.equal(root.attributes.has("data-one"), false);
});

test("it stays while anyone still holds it, whoever lets go first", () => {
  const root = fakeRoot();
  const first = holdRootMark("data-two", "", root);
  const second = holdRootMark("data-two", "", root);
  first();
  assert.equal(root.attributes.has("data-two"), true);
  second();
  assert.equal(root.attributes.has("data-two"), false);
});

test("letting go twice counts once", () => {
  const root = fakeRoot();
  const first = holdRootMark("data-three", "", root);
  const second = holdRootMark("data-three", "", root);
  first();
  first();
  assert.equal(root.attributes.has("data-three"), true);
  second();
  assert.equal(root.attributes.has("data-three"), false);
});

test("marks of different names do not count for each other", () => {
  const root = fakeRoot();
  const one = holdRootMark("data-four", "", root);
  const other = holdRootMark("data-five", "", root);
  one();
  assert.equal(root.attributes.has("data-four"), false);
  assert.equal(root.attributes.has("data-five"), true);
  other();
});

test("without a document there is nothing to mark and nothing to undo", () => {
  const release = holdRootMark("data-six", "", null);
  assert.doesNotThrow(release);
});
