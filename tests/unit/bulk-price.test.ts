import { describe, expect, it } from 'vitest';
import { computeBulkPrice } from '../../schema/pricing';

describe('computeBulkPrice', () => {
  it('raises by a percent', () => {
    expect(computeBulkPrice(10000, { direction: 'raise', mode: 'percent', amount: 10, round: 'none' })).toBe(11000);
  });
  it('rounds half up to the whole peso', () => {
    // 100.50 + 10% = 110.55 → ₱111.00
    expect(computeBulkPrice(10050, { direction: 'raise', mode: 'percent', amount: 10, round: 'peso' })).toBe(11100);
  });
  it('lowers by pesos and may go below zero (the caller flags it)', () => {
    expect(computeBulkPrice(500, { direction: 'lower', mode: 'peso', amount: 10, round: 'none' })).toBe(-500);
  });
  it('rounds half up to the centavo', () => {
    // 9.99 × 0.667 = 6.66333 → ₱6.66
    expect(computeBulkPrice(999, { direction: 'lower', mode: 'percent', amount: 33.3, round: 'none' })).toBe(666);
  });
  it('raises by pesos with centavos', () => {
    expect(computeBulkPrice(10000, { direction: 'raise', mode: 'peso', amount: 2.5, round: 'none' })).toBe(10250);
  });
  it('rounds a half centavo up', () => {
    expect(computeBulkPrice(5, { direction: 'raise', mode: 'percent', amount: 10, round: 'none' })).toBe(6);
  });
});
