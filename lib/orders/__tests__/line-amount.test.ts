import { describe, expect, it } from 'vitest';
import { cutFeeCents, lineSubtotalCents } from '../line-amount';

describe('lineSubtotalCents', () => {
  it('charges per piece by quantity', () => {
    expect(lineSubtotalCents(10000, false, { qty: 3 })).toBe(30000);
  });
  it('charges weighed goods by kg, rounded to a centavo', () => {
    expect(lineSubtotalCents(33333, true, { qty: 1, weightKg: 0.5 })).toBe(16667);
  });
});

describe('cutFeeCents', () => {
  it('is per piece, per kg or free', () => {
    expect(cutFeeCents({ feeType: 'per_piece', feeCents: 500 }, { qty: 3 })).toBe(1500);
    expect(cutFeeCents({ feeType: 'per_kg', feeCents: 2000 }, { qty: 1, weightKg: 1.25 })).toBe(2500);
    expect(cutFeeCents({ feeType: 'free', feeCents: 900 }, { qty: 2 })).toBe(0);
  });
  it('is nothing without a cut', () => {
    expect(cutFeeCents(undefined, { qty: 2 })).toBe(0);
  });
});
