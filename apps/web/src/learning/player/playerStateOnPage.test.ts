// Run: node --test apps/web/src/learning/player/playerStateOnPage.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PAGE_PLAYER_INSTALLED_ATTRIBUTE,
  PAGE_PLAYER_STATE_ATTRIBUTE,
  copyPlayerStateToPage,
  markPlayerInstalled,
  playerStateWords,
  type PlayerState,
} from "./playerStateOnPage.ts";

/** A slot in which these attributes are found, and a main box to write on. */
function page(marks: string[], onSlotItself = false) {
  const attributes = new Map<string, string>();
  let writes = 0;
  const slot = {
    matches: (selector: string) =>
      onSlotItself && marks.includes(selector.slice(1, -1)),
    querySelector: (selector: string) =>
      !onSlotItself && marks.includes(selector.slice(1, -1)) ? {} : null,
  } as unknown as Element;
  const main = {
    hasAttribute: (name: string) => attributes.has(name),
    getAttribute: (name: string) => attributes.get(name) ?? null,
    setAttribute: (name: string, value: string) => {
      writes += 1;
      attributes.set(name, value);
    },
    removeAttribute: (name: string) => {
      writes += 1;
      attributes.delete(name);
    },
  } as unknown as Element;
  return {
    slot,
    main,
    words: () => attributes.get(PAGE_PLAYER_STATE_ATTRIBUTE),
    writes: () => writes,
  };
}

await test("the words are the set states, in one fixed order", () => {
  const set = new Set<PlayerState>(["short", "shortened"]);
  assert.equal(
    playerStateWords((state) => set.has(state)),
    "shortened short",
  );
  assert.equal(
    playerStateWords(() => false),
    "",
  );
});

await test("no word is part of another, so a rule for one never reads another", () => {
  // `[data-lesson-player~="short"]` matches a whole word only.
  const words = playerStateWords(() => true).split(" ");
  assert.equal(new Set(words).size, words.length);
  assert.ok(words.includes("short") && words.includes("very-short"));
  assert.ok(words.every((word) => !word.includes(" ") && word !== ""));
});

await test("the slot's states are written on the main box", () => {
  const p = page([
    "data-learning-player-shortened",
    "data-learning-player-held",
  ]);
  copyPlayerStateToPage(p.slot, p.main);
  assert.equal(p.words(), "shortened held");
});

await test("a state on the slot itself counts too", () => {
  const p = page(["data-learning-player-resizing"], true);
  copyPlayerStateToPage(p.slot, p.main);
  assert.equal(p.words(), "resizing");
});

await test("nothing is written when nothing changed", () => {
  const p = page(["data-learning-player-grown"]);
  copyPlayerStateToPage(p.slot, p.main);
  copyPlayerStateToPage(p.slot, p.main);
  assert.equal(p.writes(), 1);
  const empty = page([]);
  copyPlayerStateToPage(empty.slot, empty.main);
  assert.equal(empty.writes(), 0);
});

await test("the attribute goes away with the last state", () => {
  const marks = ["data-learning-player-short"];
  const p = page(marks);
  copyPlayerStateToPage(p.slot, p.main);
  marks.length = 0;
  copyPlayerStateToPage(p.slot, p.main);
  assert.equal(p.words(), undefined);
});

await test("the installed mark follows the player from one main box to another", () => {
  const box = () => {
    const attributes = new Set<string>();
    return {
      attributes,
      setAttribute: (name: string) => attributes.add(name),
      removeAttribute: (name: string) => attributes.delete(name),
    };
  };
  const first = box();
  const second = box();
  const hostIn = (main: unknown) =>
    ({ closest: () => main }) as unknown as Element;

  let marked = markPlayerInstalled(hostIn(first), null);
  assert.equal(marked, first as unknown as Element);
  assert.ok(first.attributes.has(PAGE_PLAYER_INSTALLED_ATTRIBUTE));

  marked = markPlayerInstalled(hostIn(second), marked);
  assert.ok(!first.attributes.has(PAGE_PLAYER_INSTALLED_ATTRIBUTE));
  assert.ok(second.attributes.has(PAGE_PLAYER_INSTALLED_ATTRIBUTE));

  // The player is gone: no box keeps the mark.
  marked = markPlayerInstalled(null, marked);
  assert.equal(marked, null);
  assert.ok(!second.attributes.has(PAGE_PLAYER_INSTALLED_ATTRIBUTE));
});
