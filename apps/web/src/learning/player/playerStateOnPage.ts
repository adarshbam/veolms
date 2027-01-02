/**
 * The states of the lesson's video that style something outside its own
 * slot: the player, which is laid over the page beside the lesson column.
 * Each is an attribute `data-learning-player-<state>` inside the slot,
 * written by React, by the resize grip while it is dragged and by a linked
 * comment that holds the video in view.
 */
export const PLAYER_STATES = [
  "grown",
  "shortened",
  "hidden",
  "tiny",
  "short",
  "very-short",
  "compact",
  "resizing",
  "held",
] as const;

export type PlayerState = (typeof PLAYER_STATES)[number];

/** The attribute inside the slot that says the video is in this state. */
export const playerStateAttribute = (state: PlayerState) =>
  `data-learning-player-${state}`;

/**
 * The attribute on the page's main box that lists the states the video is
 * in, as words: `data-lesson-player="shortened short"`.
 *
 * The stylesheet used to ask the main box itself, with
 * `.courses-main:has([data-learning-player-short])`. A `:has()` on the box
 * that holds the whole page is answered by a walk through everything in
 * that box, and it is asked again whenever an element is added anywhere in
 * it: every comment and every lesson row that scrolled into view paid for
 * each such question. The rules read this attribute instead
 * (`.courses-main[data-lesson-player~="short"]`), which costs nothing until
 * the video's state really changes.
 */
export const PAGE_PLAYER_STATE_ATTRIBUTE = "data-lesson-player";

/** The states that are set, as the words of the page's attribute. */
export function playerStateWords(
  isSet: (state: PlayerState) => boolean,
): string {
  return PLAYER_STATES.filter(isSet).join(" ");
}

/** Writes the states found in the slot on the page's main box. */
export function copyPlayerStateToPage(slot: Element, main: Element): void {
  const words = playerStateWords((state) => {
    const mark = `[${playerStateAttribute(state)}]`;
    return slot.matches(mark) || slot.querySelector(mark) !== null;
  });
  if (words === "") {
    if (main.hasAttribute(PAGE_PLAYER_STATE_ATTRIBUTE)) {
      main.removeAttribute(PAGE_PLAYER_STATE_ATTRIBUTE);
    }
  } else if (main.getAttribute(PAGE_PLAYER_STATE_ATTRIBUTE) !== words) {
    main.setAttribute(PAGE_PLAYER_STATE_ATTRIBUTE, words);
  }
}

/**
 * Set on the page's main box while the player is installed in it. The
 * slot's first-paint chrome and loader step aside then (learning.css); the
 * rule used to find the player with a `:has()` on the main box.
 */
export const PAGE_PLAYER_INSTALLED_ATTRIBUTE = "data-lesson-player-installed";

/**
 * Moves the "installed" mark to the main box the player is in now, and
 * returns that box (none when the player is not in a page).
 */
export function markPlayerInstalled(
  host: Element | null,
  marked: Element | null,
): Element | null {
  const main = host?.closest(".courses-main") ?? null;
  if (main === marked) return marked;
  marked?.removeAttribute(PAGE_PLAYER_INSTALLED_ATTRIBUTE);
  main?.setAttribute(PAGE_PLAYER_INSTALLED_ATTRIBUTE, "");
  return main;
}
