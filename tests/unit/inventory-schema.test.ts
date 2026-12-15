import { describe, expect, it } from 'vitest';
import { adjustSchema, formatQty, fromBaseUnits, movementsQuerySchema, toBaseUnits } from '../../schema/inventory';

const ID = '11111111-1111-4111-8111-111111111111';

describe('toBaseUnits', () => {
  it('kg becomes grams, up to 3 decimals', () => {
    expect(toBaseUnits('kg', '1.255')).toBe(1255);
    expect(toBaseUnits('kg', '2')).toBe(2000);
    expect(toBaseUnits('kg', ' 0.5 ')).toBe(500);
    expect(toBaseUnits('kg', '0.001')).toBe(1);
  });

  it('kg with more than 3 decimals is refused (0.0004 kg would round to 0 g)', () => {
    expect(() => toBaseUnits('kg', '0.0004')).toThrow();
    expect(() => toBaseUnits('kg', '1.2555')).toThrow();
  });

  it('pieces, packs and trays must be whole numbers', () => {
    expect(toBaseUnits('piece', '3')).toBe(3);
    expect(toBaseUnits('pack', '12')).toBe(12);
    expect(() => toBaseUnits('piece', '2.5')).toThrow();
    expect(() => toBaseUnits('tray', '1.0')).toThrow();
  });

  it('zero, negative, blank and text are refused', () => {
    for (const bad of ['0', '0.000', '-1', '', 'abc', '1e3', '1,5']) {
      expect(() => toBaseUnits('kg', bad), bad).toThrow();
    }
    expect(() => toBaseUnits('piece', '0')).toThrow();
  });

  it('refuses absurdly large quantities', () => {
    expect(() => toBaseUnits('kg', '100000')).toThrow();
    expect(() => toBaseUnits('piece', '100000000')).toThrow();
  });
});

describe('fromBaseUnits / formatQty', () => {
  it('grams back to kg without trailing zeros', () => {
    expect(fromBaseUnits('kg', 1255)).toBe('1.255');
    expect(fromBaseUnits('kg', 2000)).toBe('2');
    expect(fromBaseUnits('kg', 500)).toBe('0.5');
    expect(fromBaseUnits('kg', 0)).toBe('0');
    expect(fromBaseUnits('kg', -1300)).toBe('-1.3');
    expect(fromBaseUnits('piece', 3)).toBe('3');
  });

  it('formats with the unit', () => {
    expect(formatQty('kg', 1300)).toBe('1.3 kg');
    expect(formatQty('piece', 1)).toBe('1 piece');
    expect(formatQty('piece', 3)).toBe('3 pieces');
    expect(formatQty('tray', 2)).toBe('2 trays');
  });
});

describe('adjustSchema', () => {
  const base = { branchProductId: ID, quantity: '1.5', note: 'Found in chiller' };

  it('adding needs an expiry date', () => {
    const r = adjustSchema.safeParse({ ...base, direction: 'add', reasonType: 'adjustment' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(['expiryDate']);
    expect(adjustSchema.safeParse({ ...base, direction: 'add', reasonType: 'adjustment', expiryDate: '2026-12-31' }).success).toBe(true);
  });

  it('removing needs no expiry date', () => {
    expect(adjustSchema.safeParse({ ...base, direction: 'remove', reasonType: 'wastage' }).success).toBe(true);
  });

  it('wastage can only remove stock', () => {
    const r = adjustSchema.safeParse({ ...base, direction: 'add', reasonType: 'wastage', expiryDate: '2026-12-31' });
    expect(r.success).toBe(false);
  });

  it('a note is required', () => {
    expect(adjustSchema.safeParse({ ...base, note: '  ', direction: 'remove', reasonType: 'adjustment' }).success).toBe(false);
  });

  it('only adjustment and wastage are allowed as reasons', () => {
    expect(adjustSchema.safeParse({ ...base, direction: 'remove', reasonType: 'sale' }).success).toBe(false);
  });
});

describe('movementsQuerySchema', () => {
  it('parses filters', () => {
    expect(movementsQuerySchema.parse({ branchId: ID, type: 'wastage', from: '2026-12-01', to: '2026-12-15', q: ' belly ', hideSales: 'true' })).toEqual({
      branchId: ID, type: 'wastage', from: '2026-12-01', to: '2026-12-15', q: 'belly', hideSales: true,
    });
    expect(movementsQuerySchema.parse({ branchId: ID })).toEqual({ branchId: ID, hideSales: false });
  });

  it('refuses a start after the end and unknown types', () => {
    expect(movementsQuerySchema.safeParse({ branchId: ID, from: '2026-12-15', to: '2026-12-01' }).success).toBe(false);
    expect(movementsQuerySchema.safeParse({ branchId: ID, type: 'theft' }).success).toBe(false);
  });
});
