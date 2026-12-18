import { describe, expect, it } from 'vitest';
import { receiveSchema, toCents } from '../../schema/inventory';

const ID = '11111111-1111-4111-8111-111111111111';
const LINE = { branchProductId: ID, quantity: '2.5', unitCost: '280.50', expiryDate: '2027-01-31' };
const OK = { branchId: ID, supplierId: ID, receiptNo: 'DR-1001', receivedAt: '2026-12-15T02:30:00.000Z', lines: [LINE] };
const issues = (v: unknown) => {
  const r = receiveSchema.safeParse(v);
  return r.success ? [] : r.error.issues.map((i) => i.path.join('.'));
};

describe('toCents', () => {
  it('pesos typed as text become cents', () => {
    expect(toCents('280.50')).toBe(28050);
    expect(toCents('0')).toBe(0);
    expect(toCents('12')).toBe(1200);
    expect(toCents(' 0.1 ')).toBe(10);
  });
  it('refuses negatives, 3 decimals, text and huge amounts', () => {
    for (const bad of ['-1', '1.234', 'abc', '', '1,5', '99999999']) expect(() => toCents(bad), bad).toThrow();
  });
});

describe('receiveSchema', () => {
  it('accepts a full receiving; note and batch code are optional', () => {
    expect(receiveSchema.safeParse(OK).success).toBe(true);
    expect(receiveSchema.safeParse({ ...OK, note: 'Cold chain ok', lines: [{ ...LINE, batchCode: 'B7' }] }).success).toBe(true);
  });
  it('the receipt number is required', () => {
    expect(issues({ ...OK, receiptNo: '' })).toContain('receiptNo');
    expect(issues({ ...OK, receiptNo: '   ' })).toContain('receiptNo');
    expect(issues({ ...OK, receiptNo: undefined })).toContain('receiptNo');
  });
  it('needs at least one line', () => {
    expect(issues({ ...OK, lines: [] })).toContain('lines');
  });
  it('every line needs an expiry date', () => {
    expect(issues({ ...OK, lines: [{ ...LINE, expiryDate: undefined }] })).toContain('lines.0.expiryDate');
    expect(issues({ ...OK, lines: [{ ...LINE, expiryDate: '' }] })).toContain('lines.0.expiryDate');
    expect(issues({ ...OK, lines: [{ ...LINE, expiryDate: '2027-02-30' }] })).toContain('lines.0.expiryDate');
  });
  it('unit cost must be 0 or more with at most 2 decimals', () => {
    expect(receiveSchema.safeParse({ ...OK, lines: [{ ...LINE, unitCost: '0' }] }).success).toBe(true);
    for (const bad of ['-1', '1.234', 'abc', ''])
      expect(issues({ ...OK, lines: [{ ...LINE, unitCost: bad }] }), bad).toContain('lines.0.unitCost');
  });
  it('unit cost above ₱1,000,000 is a 400 on that line, not a crash', () => {
    expect(receiveSchema.safeParse({ ...OK, lines: [{ ...LINE, unitCost: '1000000' }] }).success).toBe(true);
    for (const big of ['2000000', '1000000.01'])
      expect(issues({ ...OK, lines: [{ ...LINE, unitCost: big }] }), big).toContain('lines.0.unitCost');
  });
  it('quantity must be a number', () => {
    expect(issues({ ...OK, lines: [{ ...LINE, quantity: 'x' }] })).toContain('lines.0.quantity');
  });
  it('received at must be a date and time', () => {
    expect(issues({ ...OK, receivedAt: 'yesterday' })).toContain('receivedAt');
  });
  it('the supplier is required', () => {
    for (const supplierId of [undefined, '', null]) {
      const r = receiveSchema.safeParse({ ...OK, supplierId });
      expect(r.success ? [] : r.error.issues.map((i) => [i.path.join('.'), i.message])).toEqual([['supplierId', 'Pick a supplier']]);
    }
  });
  it('blank optional text becomes undefined', () => {
    const r = receiveSchema.parse({ ...OK, note: '  ', lines: [{ ...LINE, batchCode: '' }] });
    expect([r.note, r.lines[0].batchCode]).toEqual([undefined, undefined]);
  });
});
