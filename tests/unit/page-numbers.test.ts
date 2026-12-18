import { describe, expect, it } from 'vitest';
import { pageNumbers, pageSlice } from '../../lib/page-numbers';

// 0 stands for the "…" gap.
describe('pageNumbers', () => {
  it('lists every page when there are 7 or fewer', () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageNumbers(7, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('shows the first five and the last page near the start', () => {
    expect(pageNumbers(1, 13)).toEqual([1, 2, 3, 4, 5, 0, 13]);
    expect(pageNumbers(4, 13)).toEqual([1, 2, 3, 4, 5, 0, 13]);
  });

  it('shows the neighbours of the current page in the middle', () => {
    expect(pageNumbers(6, 13)).toEqual([1, 0, 5, 6, 7, 0, 13]);
  });

  it('shows the last five and the first page near the end', () => {
    expect(pageNumbers(10, 13)).toEqual([1, 0, 9, 10, 11, 12, 13]);
    expect(pageNumbers(13, 13)).toEqual([1, 0, 9, 10, 11, 12, 13]);
  });
});

describe('pageSlice', () => {
  const list = Array.from({ length: 24 }, (_, i) => i + 1);

  it('gives the rows of a page and the range text numbers', () => {
    expect(pageSlice(list, 0, 10)).toEqual({ rows: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], page: 0, pages: 3, from: 1, to: 10 });
    expect(pageSlice(list, 2, 10)).toMatchObject({ rows: [21, 22, 23, 24], from: 21, to: 24 });
  });

  it('moves a page past the end back to the last page', () => {
    expect(pageSlice(list, 9, 10)).toMatchObject({ page: 2, from: 21 });
    expect(pageSlice(list, 1, 25)).toMatchObject({ page: 0, pages: 1, from: 1, to: 24 });
  });

  it('handles an empty list', () => {
    expect(pageSlice([], 3, 10)).toEqual({ rows: [], page: 0, pages: 1, from: 0, to: 0 });
  });
});
