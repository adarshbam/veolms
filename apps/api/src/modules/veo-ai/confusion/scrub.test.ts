import assert from "node:assert/strict";
import { test } from "node:test";
import { scrubLearnerText } from "./scrub.ts";

const names = ["Riya Sharma", "riya_s", "Al"];

test("names, their parts and mentions", () => {
  assert.equal(
    scrubLearnerText("Thanks Riya Sharma and riya, see @riya_s", names),
    "Thanks [name] and [name], see [name]",
  );
});

test("email, phone and link", () => {
  assert.equal(
    scrubLearnerText(
      "mail riya.s@example.com or +91 98765 43210, see https://x.dev/u/riya",
      names,
    ),
    "mail [email] or [phone], see [link]",
  );
});

test("short names and ordinary words are left alone", () => {
  const text = "My program runs on port 3000 with algorithm v2";
  assert.equal(scrubLearnerText(text, names), text);
});

test("a name in another script", () => {
  assert.equal(
    scrubLearnerText("धन्यवाद रिया जी", ["रिया"]),
    "धन्यवाद [name] जी",
  );
});

test("regex characters in a name do not throw", () => {
  assert.doesNotThrow(() => scrubLearnerText("why (a+b)*c?", ["(a+b)*", "?"]));
});

test("a name inside a longer word is left alone", () => {
  assert.equal(
    scrubLearnerText("Use the Sharman library", ["Riya Sharma"]),
    "Use the Sharman library",
  );
});
