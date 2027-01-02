// Run: node --test apps/web/scripts/css-selector-lookup.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canBeFiled,
  lastPartStart,
  namesOf,
  selectorListPerChoice,
  selectorPerChoice,
  splitOutside,
} from "./css-selector-lookup.mjs";

const lastPart = (selector) => selector.slice(lastPartStart(selector));

await test("a selector list is split at its own commas only", () => {
  assert.deepEqual(splitOutside('.a:is(.b,.c),[title="x,y"],.d\\,e', [","]), [
    ".a:is(.b,.c)",
    '[title="x,y"]',
    ".d\\,e",
  ]);
});

await test("the last part starts after the last combinator outside brackets", () => {
  assert.equal(lastPart(".a > .b:is(.c .d, .e)"), ".b:is(.c .d, .e)");
  assert.equal(lastPart('.a [title="x > y"]'), '[title="x > y"]');
  assert.equal(lastPart(".a\\ b .c"), ".c");
});

await test("a part that names a class, id, attribute or tag is filed already", () => {
  for (const selector of [
    ".card",
    "a:hover",
    ".list > li:not(.x)",
    "[data-state=open]::before",
    "#root",
    ":is(.only)",
    ".a :where(.b:hover)",
    ":root",
    ".a :focus-visible",
  ]) {
    assert.equal(canBeFiled(lastPart(selector)), true, selector);
    assert.equal(selectorPerChoice(selector), null, selector);
  }
});

await test("one of several tags is written once per tag", () => {
  assert.deepEqual(selectorPerChoice(".courses-nav :is(button, a):hover"), [
    ".courses-nav :is(button, a):hover:where(button)",
    ".courses-nav :is(button, a):hover:where(a)",
  ]);
});

await test("the pseudo-element stays last", () => {
  assert.deepEqual(selectorPerChoice(".a > :is(.b, [data-x], span)::before"), [
    ".a > :is(.b, [data-x], span):where(.b)::before",
    ".a > :is(.b, [data-x], span):where([data-x])::before",
    ".a > :is(.b, [data-x], span):where(span)::before",
  ]);
  assert.deepEqual(
    selectorPerChoice(":is(.a:where([x]),.a:where([y])):before"),
    [":is(.a:where([x]),.a:where([y])):where(.a):before"],
  );
});

await test("a choice that is a whole selector counts by its last part", () => {
  assert.deepEqual(
    selectorPerChoice(":root .app :is(.x:fullscreen, .x:fullscreen .y, video)"),
    [
      ":root .app :is(.x:fullscreen, .x:fullscreen .y, video):where(.x)",
      ":root .app :is(.x:fullscreen, .x:fullscreen .y, video):where(.y)",
      ":root .app :is(.x:fullscreen, .x:fullscreen .y, video):where(video)",
    ],
  );
});

await test("choices inside choices are followed", () => {
  assert.deepEqual(
    namesOf(
      ":where(button, [data-s], :where(label, div):has(> [data-q])):not(.f)",
    ),
    ["button", "[data-s]", "label", "div"],
  );
});

await test("what is excluded or looked for inside is never taken for a name", () => {
  assert.equal(namesOf(":not(.a, .b)"), null);
  assert.equal(namesOf(":has(.a)"), null);
  assert.equal(selectorPerChoice(".list > :not(:last-child)"), null);
});

await test("a choice that names nothing leaves the selector alone", () => {
  for (const selector of [
    ".p :is(.a, *)",
    ".p :is(.a, :hover)",
    ".list > *",
    "::view-transition-old(root)",
    ":where(.space-y-1 > :not(:last-child))",
  ]) {
    assert.equal(selectorPerChoice(selector), null, selector);
  }
});

await test("escaped class names are kept whole", () => {
  assert.deepEqual(
    selectorPerChoice(".\\[\\&_\\:is\\(button\\,a\\)\\]\\:h-4 :is(button,a)"),
    [
      ".\\[\\&_\\:is\\(button\\,a\\)\\]\\:h-4 :is(button,a):where(button)",
      ".\\[\\&_\\:is\\(button\\,a\\)\\]\\:h-4 :is(button,a):where(a)",
    ],
  );
});

await test("a nested rule and a keyframe step are left alone", () => {
  assert.equal(selectorPerChoice("& :is(button, a)"), null);
  assert.equal(selectorPerChoice("50%"), null);
  assert.equal(selectorPerChoice("from"), null);
});

await test("a list changes only where it has to", () => {
  assert.equal(selectorListPerChoice(".a,.b:hover"), null);
  assert.equal(
    selectorListPerChoice(".a,.n :is(b,i),.c"),
    ".a,.n :is(b,i):where(b),.n :is(b,i):where(i),.c",
  );
});
