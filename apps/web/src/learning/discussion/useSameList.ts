import { useRef } from "react";
import { sameItems } from "./keepBySource";

/**
 * `next`, as the list this was given at the last render while both hold
 * the very same items in the same order.
 *
 * Why: a list put together on every render is a new array each time. What
 * takes it (memos, the virtual list, each card's place in it) then took an
 * unchanged list for a new one and did all its work again.
 */
export function useSameList<Item>(next: Item[]): Item[] {
  const lastRef = useRef(next);
  if (!sameItems(lastRef.current, next)) lastRef.current = next;
  return lastRef.current;
}
