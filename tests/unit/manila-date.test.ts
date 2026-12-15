import { describe, expect, it, vi } from 'vitest';
import { manilaDayRange, manilaToday } from '../../lib/manila-date';

describe('manila dates', () => {
  it('today is the Manila calendar date, not UTC', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T17:30:00Z')); // 01:30 on 15 Dec in Manila
    expect(manilaToday()).toBe('2026-12-15');
    vi.setSystemTime(new Date('2026-12-15T15:59:00Z')); // 23:59 on 15 Dec in Manila
    expect(manilaToday()).toBe('2026-12-15');
    vi.useRealTimers();
  });

  it('a day range covers Manila midnight to midnight', () => {
    expect(manilaDayRange('2026-12-15', '2026-12-15')).toEqual({
      gte: new Date('2026-12-14T16:00:00Z'),
      lt: new Date('2026-12-15T16:00:00Z'),
    });
  });

  it('a range ends after the last day, across a month end', () => {
    expect(manilaDayRange('2026-11-30', '2026-12-31')).toEqual({
      gte: new Date('2026-11-29T16:00:00Z'),
      lt: new Date('2026-12-31T16:00:00Z'),
    });
  });
});
