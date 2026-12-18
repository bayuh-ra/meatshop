import { describe, expect, it } from 'vitest';
import { addDays, dayLabel, groupByDay } from '../../lib/manila-date';

describe('days in Manila', () => {
  it('moves a date across months', () => {
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('names today and yesterday, and adds the year for older years', () => {
    expect(dayLabel('2026-12-16', '2026-12-16')).toBe('Today, December 16');
    expect(dayLabel('2026-12-15', '2026-12-16')).toBe('Yesterday, December 15');
    expect(dayLabel('2026-12-14', '2026-12-16')).toBe('Monday, December 14');
    expect(dayLabel('2025-12-31', '2026-12-16')).toBe('Wednesday, December 31, 2025');
  });

  it('groups by the Manila day, not the UTC day', () => {
    // 15:59 UTC is 11:59 PM in Manila; 16:00 UTC is already the next day.
    const rows = ['2026-12-15T16:00:00Z', '2026-12-15T15:59:00Z'];
    expect(groupByDay(rows, (r) => r)).toEqual([{ day: '2026-12-16', rows: [rows[0]] }, { day: '2026-12-15', rows: [rows[1]] }]);
  });
});
