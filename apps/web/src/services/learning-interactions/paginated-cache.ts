import type { InfiniteData } from "@tanstack/react-query";

export function isInfiniteCacheData<TPage>(
  value: unknown,
): value is InfiniteData<TPage> {
  return Boolean(
    value &&
    typeof value === "object" &&
    Array.isArray((value as { pages?: unknown }).pages) &&
    Array.isArray((value as { pageParams?: unknown }).pageParams),
  );
}

export function mapPaginatedCache<TPage>(
  value: TPage | InfiniteData<TPage> | undefined,
  updatePage: (page: TPage) => TPage,
): TPage | InfiniteData<TPage> | undefined {
  if (!value) return value;
  if (!isInfiniteCacheData<TPage>(value)) return updatePage(value);

  let changed = false;
  const pages = value.pages.map((page) => {
    const nextPage = updatePage(page);
    changed ||= nextPage !== page;
    return nextPage;
  });

  return changed ? { ...value, pages } : value;
}

export function mapFirstPaginatedPage<TPage>(
  value: TPage | InfiniteData<TPage> | undefined,
  updatePage: (page: TPage) => TPage,
): TPage | InfiniteData<TPage> | undefined {
  if (!value) return value;
  if (!isInfiniteCacheData<TPage>(value)) return updatePage(value);

  const firstPage = value.pages[0];
  if (firstPage === undefined) return value;
  const nextFirstPage = updatePage(firstPage);
  return nextFirstPage === firstPage
    ? value
    : { ...value, pages: [nextFirstPage, ...value.pages.slice(1)] };
}

/**
 * `items` with each one passed through `project`. While `project` gives
 * every item back as it is, the array given comes back too, and no new one
 * is made.
 */
export function projectItems<TItem>(
  items: TItem[],
  project: (item: TItem) => TItem,
): TItem[] {
  let projected: TItem[] | undefined;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index] as TItem;
    const next = project(item);
    if (!projected && next !== item) projected = items.slice(0, index);
    projected?.push(next);
  }
  return projected ?? items;
}

/**
 * A list with each page passed through `projectPage`. A page it gives back
 * as it is stays that object, and so does the whole list while that holds
 * for all its pages.
 *
 * Why: the list hooks project their pages on every render. Made anew each
 * time, a list that had not changed still looked new to everything drawn
 * from it, so a lesson's comments were all worked out and drawn again at
 * each render of the discussion (each letter typed in the comment box).
 */
export function projectInfinitePages<TPage, TPageParam>(
  data: InfiniteData<TPage, TPageParam>,
  projectPage: (page: TPage) => TPage,
): InfiniteData<TPage, TPageParam> {
  let changed = false;
  const pages = data.pages.map((page) => {
    const nextPage = projectPage(page);
    changed ||= nextPage !== page;
    return nextPage;
  });
  return changed ? { ...data, pages } : data;
}
