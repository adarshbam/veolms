/** On an element none of which can be seen right now. */
export const OUT_OF_SIGHT_ATTRIBUTE = "data-out-of-sight";

/**
 * Marks `element` with `data-out-of-sight` for as long as none of it can be
 * seen: scrolled out of its list, or behind a section heading that holds at
 * the top of the list (the lessons under a held heading are cut away with a
 * `clip-path`, which the observer counts). Returns the function that stops
 * the watching and takes the mark away.
 *
 * For decoration that moves for ever. The browser hands such an animation to
 * the compositor only while its element is drawn. Out of sight, the page
 * itself moves it and puts its layers together again for every frame: with
 * the lesson being played scrolled out of the Lessons sheet, a page nobody
 * touched kept a low-end phone busy for 2.9 of every 3 seconds, and a slow
 * laptop for 1.8 (2 Jan 2027). Standing still out of sight costs nothing
 * and shows nothing.
 */
export function markOutOfSight(
  element: Pick<Element, "toggleAttribute" | "removeAttribute">,
  Observer:
    typeof IntersectionObserver | undefined = globalThis.IntersectionObserver,
): () => void {
  if (!Observer) return () => undefined;
  const observer = new Observer((entries) => {
    // Several changes can arrive together: the last is how it stands now.
    const latest = entries[entries.length - 1];
    if (!latest) return;
    element.toggleAttribute(OUT_OF_SIGHT_ATTRIBUTE, !latest.isIntersecting);
  });
  observer.observe(element as Element);
  return () => {
    observer.disconnect();
    element.removeAttribute(OUT_OF_SIGHT_ATTRIBUTE);
  };
}
