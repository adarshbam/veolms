import assert from "node:assert/strict";
import { test } from "node:test";
import { vttToText } from "./lecture-context.ts";

await test("vttToText keeps speech once and drops timings and tags", () => {
  const vtt =
    "WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\n<v Teacher>Hello &amp; welcome</v>\n\n" +
    "2\n00:00:02.000 --> 00:00:03.000\nHello &amp; welcome\n\n" +
    "3\n00:00:03.000 --> 00:00:04.000\nto Node.js";
  assert.equal(vttToText(vtt), "Hello & welcome to Node.js");
});
