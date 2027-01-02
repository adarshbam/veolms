import { useLayoutEffect, useRef, type RefObject } from "react";
import {
  PAGE_PLAYER_STATE_ATTRIBUTE,
  PLAYER_STATES,
  copyPlayerStateToPage,
  playerStateAttribute,
} from "../../player/playerStateOnPage";

/**
 * Keeps the video's state written on the page's main box, where the rules
 * for the player read it (see `playerStateOnPage`).
 *
 * The state has three writers: React, the resize grip while it is dragged,
 * and a linked comment that holds the video in view. So the slot is watched
 * for those attributes, whoever writes them. What React writes is also
 * copied at the end of the same render, before anything measures the page.
 */
export function usePlayerStateOnPage(
  playerWrapRef: RefObject<HTMLElement | null>,
) {
  const copy = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    const slot = playerWrapRef.current;
    const main = slot?.closest<HTMLElement>(".courses-main");
    if (!slot || !main) return;
    const copyNow = () => copyPlayerStateToPage(slot, main);
    const watcher = new MutationObserver(copyNow);
    watcher.observe(slot, {
      attributes: true,
      subtree: true,
      attributeFilter: PLAYER_STATES.map(playerStateAttribute),
    });
    copy.current = copyNow;
    copyNow();
    return () => {
      watcher.disconnect();
      copy.current = null;
      main.removeAttribute(PAGE_PLAYER_STATE_ATTRIBUTE);
    };
  }, [playerWrapRef]);

  // After every render: React may have changed a state, or put another
  // anchor in the slot (which the watcher, set on attributes, does not see).
  useLayoutEffect(() => {
    copy.current?.();
  });
}
