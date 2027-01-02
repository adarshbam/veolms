import { useLayoutEffect } from "react";

/** How many hold each mark: it comes off with the last one. */
const holders = new Map<string, number>();

type MarkTarget = Pick<Element, "setAttribute" | "removeAttribute">;

/**
 * Puts an attribute on the root element until the returned function is
 * called. Counted by name: two parts of a page can hold the same mark and
 * let go in any order.
 *
 * For a rule that depends on something being in the page. `:root:has(.x)`
 * and `body:has(.x) .y` are asked again at every element added anywhere, on
 * every page, and answering means looking through the document;
 * `:root[data-x]` costs nothing until the mark changes.
 *
 * A mark is page-owned: list it in root.tsx (PAGE_OWNED_ATTRIBUTES).
 */
export function holdRootMark(
  name: string,
  value = "",
  root: MarkTarget | null = typeof document === "undefined"
    ? null
    : document.documentElement,
): () => void {
  if (!root) return () => {};
  const count = holders.get(name) ?? 0;
  holders.set(name, count + 1);
  if (count === 0) root.setAttribute(name, value);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    const left = (holders.get(name) ?? 1) - 1;
    if (left > 0) {
      holders.set(name, left);
      return;
    }
    holders.delete(name);
    root.removeAttribute(name);
  };
}

/** `holdRootMark` while `active`, from before the first paint. */
export function useRootMark(name: string, active = true, value = "") {
  useLayoutEffect(
    () => (active ? holdRootMark(name, value) : undefined),
    [name, active, value],
  );
}

/**
 * The mark for as long as this is in the page. It goes inside the element
 * the rule is about, so the two come and go together.
 */
export function RootMark({ name, value }: { name: string; value?: string }) {
  useRootMark(name, true, value);
  return null;
}
