import { describe, expect, it } from 'vitest';
import { bulkApplySchema, bulkInputSchema, historyQuerySchema, pesoPriceSchema, setPricesSchema } from '../../schema/pricing';

const ID = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const bulk = (o: Record<string, unknown> = {}) =>
  bulkInputSchema.safeParse({ categoryId: null, branchId: null, direction: 'raise', mode: 'percent', amount: 10, round: 'none', ...o });

describe('pesoPriceSchema', () => {
  it.each([0, '0', '0.00', 1000000.01, '1000000.01', '250.505', '-5', 'abc', ''])('rejects %s', (v) => {
    expect(pesoPriceSchema.safeParse(v).success).toBe(false);
  });
  it.each([
    [0.01, 1],
    ['0.01', 1],
    ['250.5', 25050],
    ['250.50', 25050],
    [1000000, 100000000],
    [' 12 ', 1200],
  ])('%s → %s centavos', (v, cents) => {
    expect(pesoPriceSchema.parse(v)).toBe(cents);
  });
  it('explains the 2-decimal rule', () => {
    const r = pesoPriceSchema.safeParse('250.505');
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain('2 decimals');
  });
});

describe('setPricesSchema', () => {
  it('accepts a valid change', () => {
    expect(setPricesSchema.safeParse({ productId: ID, prices: [{ branchId: ID2, oldCents: 100, newCents: 200 }] }).success).toBe(true);
  });
  it.each([0, 100000001, 1.5])('rejects newCents %s', (newCents) => {
    expect(setPricesSchema.safeParse({ productId: ID, prices: [{ branchId: ID2, oldCents: 100, newCents }] }).success).toBe(false);
  });
  it('rejects the same branch twice', () => {
    const p = { branchId: ID2, oldCents: 100, newCents: 200 };
    expect(setPricesSchema.safeParse({ productId: ID, prices: [p, p] }).success).toBe(false);
  });
  it('rejects an empty list', () => {
    expect(setPricesSchema.safeParse({ productId: ID, prices: [] }).success).toBe(false);
  });
});

describe('bulkInputSchema', () => {
  it('accepts a raise by 10%', () => expect(bulk().success).toBe(true));
  it.each([0, -1])('amount %s is rejected', (amount) => expect(bulk({ amount }).success).toBe(false));
  it('lowering by more than 100% is rejected', () => {
    const r = bulk({ direction: 'lower', amount: 100.5 });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(['amount']);
  });
  it('lowering by exactly 100% passes the schema', () => expect(bulk({ direction: 'lower', amount: 100 }).success).toBe(true));
  it('raising by more than 100% is allowed', () => expect(bulk({ amount: 150 }).success).toBe(true));
  it('lowering by ₱150 is allowed (rows below ₱0.01 are flagged in the preview)', () =>
    expect(bulk({ direction: 'lower', mode: 'peso', amount: 150 }).success).toBe(true));
  it('takes a category and branch id', () => expect(bulk({ categoryId: ID, branchId: ID2 }).success).toBe(true));
  it('rejects a bad category id', () => expect(bulk({ categoryId: 'x' }).success).toBe(false));
});

describe('bulkApplySchema', () => {
  it('accepts lines', () => {
    expect(bulkApplySchema.safeParse({ lines: [{ branchProductId: ID, oldCents: 100, newCents: 110 }] }).success).toBe(true);
  });
  it('rejects a line below ₱0.01', () => {
    expect(bulkApplySchema.safeParse({ lines: [{ branchProductId: ID, oldCents: 100, newCents: 0 }] }).success).toBe(false);
  });
  it('rejects no lines', () => expect(bulkApplySchema.safeParse({ lines: [] }).success).toBe(false));
});

describe('historyQuerySchema', () => {
  it('accepts a date range', () => {
    expect(historyQuerySchema.parse({ from: '2026-12-01', to: '2026-12-15' })).toEqual({ from: '2026-12-01', to: '2026-12-15' });
  });
  it('rejects from after to', () => expect(historyQuerySchema.safeParse({ from: '2026-12-15', to: '2026-12-01' }).success).toBe(false));
  it('rejects a bad date', () => expect(historyQuerySchema.safeParse({ from: '2026-13-01', to: '2026-12-01' }).success).toBe(false));
  it('takes an optional branch', () => {
    expect(historyQuerySchema.parse({ from: '2026-12-01', to: '2026-12-01', branchId: ID }).branchId).toBe(ID);
  });
});
