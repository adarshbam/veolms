import { useEffect, type RefObject } from "react";
import { scrollingCoverBox } from "./scrollingCoverBox";

/** How long after the last scroll step the page counts as still again. */
const SCROLL_REST_MS = 120;

/**
 * Marks the anchor of the page's cover: an empty box of no height, the
 * scroller's own child, that stays at the scroller's top edge
 * (`position: sticky`). Its one child is the cover. A scroller without one
 * (a lesson's page) is left alone. See ShellMainFrame.
 */
export const SCROLLING_COVER_ANCHOR = "data-scrolling-cover-anchor";

function findCover(scrollport: HTMLElement) {
  for (const child of scrollport.children) {
    if (child.hasAttribute(SCROLLING_COVER_ANCHOR)) {
      const cover = child.firstElementChild;
      return cover instanceof HTMLElement
        ? { anchor: child, cover }
        : undefined;
    }
  }
  return undefined;
}

/**
 * Lays a see-through cover over the page's scroller while it is being
 * scrolled without a button held, so that the page does not answer the
 * pointer for that long.
 *
 * Why: a pointer resting on the page is over a different thing at every step
 * of a scroll. Each thing it passes takes its hover look and gives it up
 * again, and where that look is eased (a course card fades its shadow and
 * ground in over 200ms) the browser repaints the thing for as long: a scroll
 * down the Courses page and back repainted cards 600 times and dropped
 * frames. With the pointer on the cover, nothing changes under it and a
 * scroll only moves what is already drawn. The cover is shown on the element
 * itself, not through React, so a scroll renders nothing.
 *
 * Why a cover, and not `pointer-events: none` on the page: that is inherited,
 * so turning it on or off made the browser work out the style of everything
 * on the page again, at the start of a scroll and again at its end. On a
 * slow laptop that was half a second each time on a list of 150 courses
 * (measured 2027-01-02: 420 to 575 ms with 5,000 to 6,500 elements on the
 * page, the same whether the rule named every element or only the
 * scroller's children). Showing one empty box costs nothing that grows with
 * the page. The cover is the scroller's own child, so the wheel over it
 * still scrolls the page.
 *
 * A scroll with a button held is someone dragging: a text selection running
 * past the edge, the scrollbar's thumb, the scroll control. Those need the
 * page under the pointer, so they are left alone.
 */
export function useScrollingMark(scrollportRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const scrollport = scrollportRef.current;
    if (!scrollport) return undefined;
    let timer = 0;
    let buttonHeld = false;
    let shown: HTMLElement | null = null;
    const rest = () => {
      timer = 0;
      if (shown) shown.style.display = "";
      shown = null;
    };
    const show = () => {
      const found = findCover(scrollport);
      if (!found) return false;
      // Read before anything is written: the layout is still as the scroll
      // left it, so these cost no work.
      const scroller = scrollport.getBoundingClientRect();
      const anchor = found.anchor.getBoundingClientRect();
      const box = scrollingCoverBox({
        scrollerTop: scroller.top + scrollport.clientTop,
        scrollerLeft: scroller.left + scrollport.clientLeft,
        visibleWidth: scrollport.clientWidth,
        visibleHeight: scrollport.clientHeight,
        anchorTop: anchor.top,
        anchorLeft: anchor.left,
      });
      const { style } = found.cover;
      style.top = `${box.top}px`;
      style.left = `${box.left}px`;
      style.width = `${box.width}px`;
      style.height = `${box.height}px`;
      style.display = "block";
      shown = found.cover;
      return true;
    };
    const onScroll = () => {
      if (buttonHeld) return;
      if (timer) {
        window.clearTimeout(timer);
      } else if (
        // With nothing that can rest on the page (a tablet under a finger),
        // there is no pointer to keep off it.
        !window.matchMedia("(any-hover: hover)").matches ||
        !show()
      ) {
        return;
      }
      timer = window.setTimeout(rest, SCROLL_REST_MS);
    };
    const onPointerDown = () => {
      buttonHeld = true;
      if (timer) {
        window.clearTimeout(timer);
        rest();
      }
    };
    const onPointerUp = () => {
      buttonHeld = false;
    };
    scrollport.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerUp, true);
    return () => {
      window.clearTimeout(timer);
      rest();
      scrollport.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
    };
  }, [scrollportRef]);
}
