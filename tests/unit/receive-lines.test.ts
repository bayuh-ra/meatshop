import { describe, expect, it } from 'vitest';
import { addBatch, addProduct, lineErrors, lineTotalCents, newLine } from '../../lib/receive-lines';

const p = (id: string, name: string, unit: 'kg' | 'pack', barcode: string | null = null) => ({ branchProductId: id, name, sku: `Item-${id}`, barcode, unit });
const RIBS = p('00001', 'Beef Ribs', 'kg');
const BACON = p('00002', 'Bacon Cut 500g', 'pack', '4800000000017');

describe('addProduct', () => {
  it('puts a new product on top: counted items start at 1, weighed ones blank', () => {
    const a = addProduct([], BACON);
    const b = addProduct(a.lines, RIBS);
    expect(b.lines.map((l) => [l.branchProductId, l.quantity])).toEqual([['00001', ''], ['00002', '1']]);
    expect(b).toMatchObject({ key: 2, isRepeat: false });
  });

  it('adds 1 when a counted item is scanned again, and keeps a typed weight', () => {
    const twice = addProduct(addProduct([], BACON).lines, BACON);
    expect(twice.lines).toHaveLength(1);
    expect(twice.lines[0].quantity).toBe('2');
    expect(twice.isRepeat).toBe(true);
    const weighed = [{ ...newLine(1, RIBS), quantity: '12.5' }];
    expect(addProduct(weighed, RIBS).lines).toEqual(weighed);
  });

  it('does not overwrite a quantity that is not a whole number', () => {
    const typo = [{ ...newLine(1, BACON), quantity: '2x' }];
    expect(addProduct(typo, BACON).lines[0].quantity).toBe('2x');
  });
});

describe('addBatch', () => {
  it('adds a second batch below the first, keeping the product and cost', () => {
    const first = { ...newLine(1, RIBS), quantity: '5', unitCost: '280', expiryDate: '2026-12-20', batchCode: 'A' };
    const other = newLine(2, BACON);
    const r = addBatch([first, other], first);
    expect(r.lines.map((l) => l.key)).toEqual([1, 3, 2]);
    expect(r.lines[1]).toEqual({ ...newLine(3, RIBS), unitCost: '280' });
  });
});

describe('line totals and errors', () => {
  it('costs weighed stock per kg and counted stock per piece', () => {
    expect(lineTotalCents({ ...newLine(1, RIBS), quantity: '12.5', unitCost: '28.50' }, 'kg')).toBe(35625);
    expect(lineTotalCents({ ...newLine(1, BACON), quantity: '24', unitCost: '190' }, 'pack')).toBe(456000);
    expect(lineTotalCents(newLine(1, RIBS), 'kg')).toBeNull();
  });

  it('lists what is missing, and refuses a past expiry date', () => {
    expect(Object.keys(lineErrors(newLine(1, RIBS), 'kg', '2026-12-16'))).toEqual(['quantity', 'unitCost', 'expiryDate']);
    const ok = { ...newLine(1, RIBS), quantity: '2', unitCost: '100', expiryDate: '2026-12-16' };
    expect(lineErrors(ok, 'kg', '2026-12-16')).toEqual({});
    expect(lineErrors(ok, 'kg', '2026-12-17')).toEqual({ expiryDate: 'Expiry date is in the past' });
  });
});
