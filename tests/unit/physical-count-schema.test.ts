import { describe, expect, it } from 'vitest';
import { completeCountSchema, countLinesSchema, startCountSchema, toCountedUnits } from '../../schema/inventory';

const ID = '11111111-1111-4111-8111-111111111111';

describe('toCountedUnits', () => {
  it('allows 0 (nothing on the shelf) as well as normal quantities', () => {
    expect(toCountedUnits('kg', '0')).toBe(0);
    expect(toCountedUnits('kg', '0.000')).toBe(0);
    expect(toCountedUnits('piece', '0')).toBe(0);
    expect(toCountedUnits('kg', '1.255')).toBe(1255);
    expect(toCountedUnits('piece', '12')).toBe(12);
  });

  it('keeps the usual rules: 3 decimals for kg, whole numbers otherwise', () => {
    expect(() => toCountedUnits('kg', '0.0004')).toThrow();
    expect(() => toCountedUnits('piece', '2.5')).toThrow();
    expect(() => toCountedUnits('piece', '-1')).toThrow();
    expect(() => toCountedUnits('kg', 'abc')).toThrow();
  });
});

describe('countLinesSchema', () => {
  it('blank counted means "not counted yet" (null); blank expiry is dropped', () => {
    const r = countLinesSchema.parse({ lines: [{ branchProductId: ID, counted: '  ', expiryDate: '' }] });
    expect(r.lines[0]).toEqual({ branchProductId: ID, counted: null });
  });

  it('keeps a typed quantity and an expiry date', () => {
    const r = countLinesSchema.parse({ lines: [{ branchProductId: ID, counted: '1.2', expiryDate: '2027-01-31' }] });
    expect(r.lines[0]).toEqual({ branchProductId: ID, counted: '1.2', expiryDate: '2027-01-31' });
  });

  it('refuses no lines, a bad id, text quantities and bad dates', () => {
    expect(countLinesSchema.safeParse({ lines: [] }).success).toBe(false);
    expect(countLinesSchema.safeParse({ lines: [{ branchProductId: 'x', counted: '1' }] }).success).toBe(false);
    expect(countLinesSchema.safeParse({ lines: [{ branchProductId: ID, counted: 'abc' }] }).success).toBe(false);
    expect(countLinesSchema.safeParse({ lines: [{ branchProductId: ID, counted: '1', expiryDate: '2027-02-30' }] }).success).toBe(false);
  });
});

describe('completeCountSchema / startCountSchema', () => {
  it('complete may send the final lines or nothing', () => {
    expect(completeCountSchema.parse({}).lines).toEqual([]);
    expect(completeCountSchema.parse({ lines: [{ branchProductId: ID, counted: '3', expiryDate: '2027-01-31' }] }).lines).toHaveLength(1);
  });

  it('start needs a branch id', () => {
    expect(startCountSchema.safeParse({ branchId: ID }).success).toBe(true);
    expect(startCountSchema.safeParse({}).success).toBe(false);
  });
});
