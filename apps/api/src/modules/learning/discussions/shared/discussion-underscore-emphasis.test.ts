import assert from "node:assert/strict";
import { test } from "node:test";

import {
  extractPlainText,
  withoutUnderscoreEmphasis,
} from "./discussion.utils.ts";

/** The pattern that read underscore emphasis before it was read in one pass. */
const PATTERN =
  /(?<![\p{L}\p{N}_@])(__|_)(?=[^\s_])([^\n]{0,1000}?[^\s_])\1(?![\p{L}\p{N}_])/gu;
const was = (text: string) => text.replace(PATTERN, "$2");

void test("underscore emphasis is read as the pattern read it", () => {
  const x = (count: number) => "x".repeat(count);
  const smile = (count: number) => "\u{1F600}".repeat(count);
  for (const text of [
    "",
    "_",
    "__",
    "_so_ and __so__",
    "_a__ __a_ ___a___ _a__b_ __a_b__ _a_b_",
    "my_file_name snake_case a_b_c",
    "@john_doe @_john_ x@_a_ 1_a_ \u00e9_a_ _a_\u00e9 _a_1",
    "(_a_) _a_. _._ __.__ -_a _a -_b_",
    "_ a_ _a _ _ _ __ __ _a b_",
    "_a\nb_ _a\rb_ _a\tb_",
    "_a_ _b_ __c__ _d __e__ f_",
    `_${smile(1)}_ ${smile(1)}_a_ _a_${smile(1)} _a${smile(1)}_`,
    "\ud83d_a_ _a_\ude00 _\ud83d_ _\ude00\ud83d_",
    `_${x(1001)}_ _${x(1002)}_ __${x(1001)}__ __${x(1002)}__ __y__`,
    `_${smile(1001)}_ _${smile(1002)}_`,
    `_${smile(600)}${x(401)}_ _${smile(600)}${x(402)}_`,
    `_a ${x(1000)}_b_ _a${x(1000)} b_ c_`,
    "_a ".repeat(400) + "b_ " + "_c ".repeat(20) + "d_",
  ]) {
    assert.equal(withoutUnderscoreEmphasis(text), was(text), text);
  }
  assert.equal(extractPlainText("_so_ my_file __so__"), "so my_file so");
});

void test("a long text of marks that are never closed is not read over and over", () => {
  // Against the pattern on the same machine in the same moment, so a busy
  // machine slows both: the pattern took 9 to 80 times as long.
  const fastest = (read: (text: string) => string, text: string) => {
    let best = Infinity;
    // The first turns warm the code up; the best of all of them counts.
    for (let turn = 0; turn < 8; turn++) {
      const started = performance.now();
      read(text);
      best = Math.min(best, performance.now() - started);
    }
    return best;
  };
  for (const unit of ["_a ", "-_a", "._a_b", "__a ", "_a\u{1F600} "]) {
    const hostile = unit.repeat(Math.floor(100_000 / unit.length));
    const before = fastest(was, hostile);
    const now = fastest(withoutUnderscoreEmphasis, hostile);
    assert.ok(
      now * 3 < before,
      `${unit} took ${now.toFixed(1)} ms, the pattern ${before.toFixed(1)} ms`,
    );
  }
});
