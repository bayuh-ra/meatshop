import { describe, expect, it } from 'vitest';
import { freshness } from '../../lib/freshness';

describe('freshness', () => {
  it('after the expiry date it is expired and the bar is full', () => {
    expect(freshness('2026-12-01', '2026-12-10', '2026-12-11')).toEqual({ tone: 'expired', label: 'Expired', percent: 100 });
  });

  it('many days left is fresh', () => {
    expect(freshness('2026-12-17', '2027-01-30', '2026-12-17')).toEqual({ tone: 'fresh', label: 'Fresh · 44 days left', percent: 0 });
  });

  it('3 days or fewer left is soon', () => {
    expect(freshness('2026-12-10', '2026-12-20', '2026-12-17')).toEqual({ tone: 'soon', label: 'Expires soon · 3 days left', percent: 70 });
    expect(freshness('2026-12-10', '2026-12-18', '2026-12-17').label).toBe('Expires soon · 1 day left');
    expect(freshness('2026-12-10', '2026-12-14', '2026-12-10').tone).toBe('fresh');
  });

  it('on the expiry day it expires today', () => {
    expect(freshness('2026-12-10', '2026-12-17', '2026-12-17')).toMatchObject({ tone: 'soon', label: 'Expires today', percent: 100 });
  });

  it('the bar stays between 0 and 100', () => {
    expect(freshness('2026-12-17', '2026-12-27', '2026-12-15').percent).toBe(0);
    expect(freshness('2026-12-17', '2026-12-17', '2026-12-17').percent).toBe(100);
  });
});
