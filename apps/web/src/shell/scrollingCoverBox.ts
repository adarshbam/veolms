/** What the cover needs to know of the page's scroller, in CSS pixels. */
export interface ScrollingCoverInput {
  /** The scroller's inner box (inside its border), on the screen. */
  scrollerTop: number;
  scrollerLeft: number;
  /** The scroller's visible width and height. */
  visibleWidth: number;
  visibleHeight: number;
  /** The cover's anchor (see `useScrollingMark`), on the screen. */
  anchorTop: number;
  anchorLeft: number;
}

/** Where the cover lies, measured from its anchor. */
export interface ScrollingCoverBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * The box that lies exactly over what the scroller shows, measured from the
 * cover's anchor.
 *
 * Exactly, and no taller: a box that reached past the last thing on the page
 * would give the page more to scroll for as long as it is shown. The anchor
 * sits inside the scroller's padding (Chrome keeps a sticky box there however
 * far the page is scrolled), so the cover starts above and to the left of it.
 * Where a browser lets the anchor travel with the page over that padding at
 * the very top, the cover travels with it: still over the page, never past
 * its end.
 */
export function scrollingCoverBox(
  input: ScrollingCoverInput,
): ScrollingCoverBox {
  return {
    top: input.scrollerTop - input.anchorTop,
    left: input.scrollerLeft - input.anchorLeft,
    width: input.visibleWidth,
    height: input.visibleHeight,
  };
}
