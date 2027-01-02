import assert from "node:assert/strict";
import { test } from "node:test";

import { extractPlainText } from "./discussion.utils.ts";

void test("ordinary Markdown and HTML read as plain text", () => {
  assert.equal(
    extractPlainText(
      '# Title\n<p class="a">Hello <b>there</b></p>\n![a cat](https://x.test/cat.png) and [the docs](https://x.test/a?b=1) (see [1]) [docs](/d) [note]',
    ),
    "Title Hello there a cat and the docs (see [1]) docs [note]",
  );
});

void test("text made to make the patterns backtrack is read quickly", () => {
  for (const unit of ["<", "[", "![", "[a]("]) {
    const hostile = unit.repeat(100_000 / unit.length);
    const started = performance.now();
    extractPlainText(hostile);
    const took = performance.now() - started;
    assert.ok(took < 1_000, `${unit} took ${Math.round(took)} ms`);
  }
});

void test("links and pictures keep their label, as the patterns did", () => {
  // `was` runs before the tags go and the links are then read a second
  // time: a text to add here must not change under either ("[[a](b)](c)"
  // and "[a](b<)>c)" would).
  const was = (text: string) =>
    text
      .replace(/!\[([^[\]]*)\]\([^)]{0,2000}\)/g, "$1")
      .replace(/\[([^[\]]+)\]\([^)]{0,2000}\)/g, "$1");
  const far = "x".repeat(2001);
  for (const text of [
    "[a](b)",
    "![](b) ![pic](b) [](b)",
    "[a]([b](c) d) [e](f)",
    "[a](b [c](d)",
    "[a](x [b) c](d) [e](f)",
    "![a](x ![b) c](d) [e](f)",
    "![a]([b](c))",
    "[![pic](p.png)](link)",
    `[a](${"x".repeat(2000)}) [b](${far}) [c](d)`,
    `[a](${far}[b](c)`,
    "[a](b\nc) [d] (e) [f]( g )",
    "[a]([a]([a](",
    "[a](".repeat(50) + ")",
    "no links at all",
  ]) {
    assert.equal(extractPlainText(text), extractPlainText(was(text)), text);
  }
});
