'use client';

import { useState } from 'react';
import { pageSlice } from '@/lib/page-numbers';

export const PAGE_SIZES = [10, 25, 50, 100] as const;

/** Splits a loaded list into pages for PageBar. Call `firstPage()` when a filter changes. */
export function usePages<T>(list: T[]) {
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<number>(PAGE_SIZES[0]);
  const slice = pageSlice(list, page, size);
  return {
    ...slice,
    size,
    total: list.length,
    goTo: setPage,
    firstPage: () => setPage(0),
    setSize: (n: number) => {
      setSize(n);
      setPage(0);
    },
  };
}

export type Pages = ReturnType<typeof usePages>;
