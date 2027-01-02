/*
 * What the open sheets share: their order, the listeners for what happens
 * outside them, and which page parts a screen reader is not to reach behind a
 * modal one. Plain DOM.
 */

export type PageSheet = {
  /** A key is going down: note whether this sheet is on top right now. */
  noteKey(): void;
  /** A key pressed with the focus outside every open sheet. */
  outsideKey(event: KeyboardEvent, target: Element): void;
  /** The focus has gone to `target`, outside every open sheet. */
  outsideFocus(target: Element): void;
};

const open: PageSheet[] = [];

const onKeyCapture = () => {
  for (const sheet of open) sheet.noteKey();
};
const isInSheet = (target: Element) =>
  Boolean(target.closest("[data-slot=drawer-popup][data-open]"));
const onDocumentKey = (event: KeyboardEvent) => {
  const { target } = event;
  if (target instanceof Element && !isInSheet(target))
    open[open.length - 1]?.outsideKey(event, target);
};
const onDocumentFocus = ({ target }: FocusEvent) => {
  if (target instanceof Element && !isInSheet(target))
    open[open.length - 1]?.outsideFocus(target);
};

export function joinPage(sheet: PageSheet) {
  leavePage(sheet);
  if (!open.length) {
    window.addEventListener("keydown", onKeyCapture, true);
    document.addEventListener("keydown", onDocumentKey);
    document.addEventListener("focusin", onDocumentFocus);
  }
  open.push(sheet);
}

export function leavePage(sheet: PageSheet) {
  const at = open.indexOf(sheet);
  if (at < 0) return;
  open.splice(at, 1);
  if (open.length) return;
  window.removeEventListener("keydown", onKeyCapture, true);
  document.removeEventListener("keydown", onDocumentKey);
  document.removeEventListener("focusin", onDocumentFocus);
}

export const isTopSheet = (sheet: PageSheet) => open[open.length - 1] === sheet;

/** How many sheets have each element hidden, so two do not undo each other. */
const hidden = new Map<Element, number>();

const LIVE = "[role=status], [role=alert], [aria-live]";
/** What may be drawn over a sheet, wherever it is in the page. */
const OVER =
  "[role=menu], [role=listbox], [role=dialog], [role=alertdialog], dialog, [data-base-ui-portal], [popover]";

/**
 * Whether `target` is in the page behind a modal sheet, and not in a message,
 * menu or dialog over it.
 */
export function isBehind(target: Element): boolean {
  for (let node: Element | null = target; node; node = node.parentElement)
    if (hidden.has(node)) return true;
  return !target.closest(`${OVER}, ${LIVE}`);
}

/**
 * `aria-hidden` on everything beside `layer`: the other children of `body`,
 * or, where one holds a live region (a message must still be read out), what
 * is beside that region inside it. A menu opened from the sheet as it slid in
 * is over it: `page` is what was in `body` before. Returns how to undo it:
 * only what was set here is restored.
 */
export function hidePage(
  layer: HTMLElement,
  page: ReadonlySet<Element>,
): () => void {
  const marked: Element[] = [];
  const hide = (parent: Element) => {
    for (const node of parent.children) {
      if (
        node === layer ||
        node.matches(`script, style, link, template, ${LIVE}`)
      )
        continue;
      if (
        parent === document.body &&
        !page.has(node) &&
        (node.matches(OVER) || node.querySelector(OVER))
      )
        continue;
      // A closed sheet is unknown to a screen reader as it is.
      if (
        node instanceof HTMLElement &&
        node.inert &&
        node.dataset.slot === "drawer-portal"
      )
        continue;
      if (node.querySelector(LIVE)) {
        hide(node);
        continue;
      }
      const count = hidden.get(node) ?? 0;
      if (!count) {
        if (node.getAttribute("aria-hidden") === "true") continue;
        node.setAttribute("aria-hidden", "true");
      }
      hidden.set(node, count + 1);
      marked.push(node);
    }
  };
  hide(document.body);
  return () => {
    for (const node of marked) {
      const count = hidden.get(node) ?? 0;
      if (count > 1) hidden.set(node, count - 1);
      else {
        hidden.delete(node);
        node.removeAttribute("aria-hidden");
      }
    }
    marked.length = 0;
  };
}

type Box = { top: number; right: number; bottom: number; left: number };

/** On a part of the page while a sheet rests over all that shows of it. */
const BEHIND = "data-behind-sheet";

/**
 * Whether `shown`, what can be seen of a part of the page, lies wholly under
 * `over`, a box whose top corners are rounded by `radius`: beside a rounded
 * corner the page shows, for as far down as the corner reaches. A part with
 * nothing to see is not covered: there is nothing to gain.
 */
export function coversBox(over: Box, shown: Box, radius = 0): boolean {
  if (shown.bottom - shown.top < 1 || shown.right - shown.left < 1) {
    return false;
  }
  if (
    over.top > shown.top + 0.5 ||
    over.bottom < shown.bottom - 0.5 ||
    over.left > shown.left + 0.5 ||
    over.right < shown.right - 0.5
  ) {
    return false;
  }
  const depth = shown.top - over.top;
  const gap =
    depth >= radius
      ? 0
      : radius - Math.sqrt(radius ** 2 - (radius - depth) ** 2);
  return (
    shown.left - over.left >= gap - 1 && over.right - shown.right >= gap - 1
  );
}

/** An element's box, less what the window and its clipping ancestors cut away. */
function shownBox(element: Element): Box {
  const own = element.getBoundingClientRect();
  const box = {
    top: Math.max(own.top, 0),
    right: Math.min(own.right, window.innerWidth),
    bottom: Math.min(own.bottom, window.innerHeight),
    left: Math.max(own.left, 0),
  };
  for (
    let node = element.parentElement;
    node && node !== document.body;
    node = node.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if (overflowX === "visible" && overflowY === "visible") continue;
    const clip = node.getBoundingClientRect();
    if (overflowY !== "visible") {
      box.top = Math.max(box.top, clip.top);
      box.bottom = Math.min(box.bottom, clip.bottom);
    }
    if (overflowX !== "visible") {
      box.left = Math.max(box.left, clip.left);
      box.right = Math.min(box.right, clip.right);
    }
  }
  return box;
}

/** How long the page behind must have been still before it is looked at again. */
const STILL_MS = 250;

/**
 * Marks `behind` (`data-behind-sheet`) while `sheet`, standing still, lies
 * over all that shows of it, so that its page can leave it undrawn. The
 * sheet must be one that lets nothing through. Returns how to end it, or
 * null where the part is not covered.
 *
 * What the mark does is the page's to say, and it must not be inherited:
 * `visibility` had every element behind styled anew each way, 240 ms on a
 * slow phone at the first move of a drag, for a lesson with its comments.
 * A clip on the box that is drawn as a layer of its own costs nothing to
 * put on or take off (learning.css has the lesson's).
 *
 * The page behind can move under a sheet at rest (a lesson picked in the
 * sheet scrolls it to its top, a picture in it loads), and then shows
 * beside the sheet what it did not before. So it is drawn again as soon as
 * it scrolls or changes size, and looked at anew once that has ended.
 *
 * Why: what is behind a sheet is still part of what the browser builds its
 * layers from, and it builds them anew whenever what is in the sheet
 * changes. The lessons list over a lesson's comments scrolled at 21 frames a
 * second on a slow phone, and at 25 to 27 with the comments not drawn.
 */
export function coverBehind(
  sheet: HTMLElement,
  behind: Element,
): (() => void) | null {
  if (behind.hasAttribute(BEHIND)) return null;
  const isCovered = () => {
    const surface = sheet.firstElementChild ?? sheet;
    const radius = Math.max(
      Number.parseFloat(getComputedStyle(sheet).borderTopLeftRadius) || 0,
      Number.parseFloat(getComputedStyle(surface).borderTopLeftRadius) || 0,
    );
    return coversBox(sheet.getBoundingClientRect(), shownBox(behind), radius);
  };
  if (!isCovered()) return null;
  behind.setAttribute(BEHIND, "");

  let timer = 0;
  const look = () => {
    timer = 0;
    behind.toggleAttribute(
      BEHIND,
      !sheet.hasAttribute("data-swiping") && isCovered(),
    );
  };
  const show = () => {
    behind.removeAttribute(BEHIND);
    window.clearTimeout(timer);
    timer = window.setTimeout(look, STILL_MS);
  };
  // A scroll does not bubble, but it is heard on its way down: the sheet's
  // own list scrolls all the time and holds nothing of the page.
  const onScroll = ({ target }: Event) => {
    if (target instanceof Node && target.contains(behind)) show();
  };
  document.addEventListener("scroll", onScroll, {
    capture: true,
    passive: true,
  });
  // An observer reports once for what it is given, before any change.
  let sized = false;
  const resize =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          if (sized) show();
          sized = true;
        });
  resize?.observe(behind);
  resize?.observe(sheet);
  // The sheet can be moved by more than its own motion: the Lessons
  // sheet's header drags it by writing the swipe's offset on it
  // (useLessonDrawerHeroControl). Whatever is written on the sheet itself
  // is heard before the next frame is drawn, and a move that ends in a
  // transition is looked at again once that has ended.
  const moved =
    typeof MutationObserver === "undefined" ? null : new MutationObserver(show);
  moved?.observe(sheet, {
    attributes: true,
    attributeFilter: ["style", "data-swiping"],
  });
  const onTransitionEnd = ({ target }: Event) => {
    if (target === sheet) show();
  };
  sheet.addEventListener("transitionend", onTransitionEnd);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("scroll", onScroll, { capture: true });
    resize?.disconnect();
    moved?.disconnect();
    sheet.removeEventListener("transitionend", onTransitionEnd);
    behind.removeAttribute(BEHIND);
  };
}
