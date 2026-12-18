// Page maths for PageBar. Pages here are 1-based for numbers shown, 0-based for state.

/** The page buttons to show, like 1 2 3 4 5 … 13. 0 stands for the "…" gap. `page` is 1-based. */
export function pageNumbers(page: number, pages: number): number[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, 0, pages];
  if (page >= pages - 3) return [1, 0, pages - 4, pages - 3, pages - 2, pages - 1, pages];
  return [1, 0, page - 1, page, page + 1, 0, pages];
}

/** The rows of one page (0-based, kept inside the list) and the 1-based "from–to" numbers. */
export function pageSlice<T>(list: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const at = Math.min(Math.max(0, page), pages - 1);
  const start = at * size;
  const rows = list.slice(start, start + size);
  return { rows, page: at, pages, from: rows.length ? start + 1 : 0, to: start + rows.length };
}
