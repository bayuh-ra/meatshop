import { describe, expect, it } from 'vitest';
import { addTransferProduct, checkTransferLine } from '../../lib/transfer-lines';

const RIBS = { productId: 'ribs', unit: 'kg' as const, onHand: 9000 };
const BACON = { productId: 'bacon', unit: 'pack' as const, onHand: 24 };

describe('addTransferProduct', () => {
  it('adds on top; counted items start at 1, weighed ones blank', () => {
    const one = addTransferProduct([], RIBS).lines;
    expect(addTransferProduct(one, BACON)).toEqual({ lines: [{ productId: 'bacon', quantity: '1' }, { productId: 'ribs', quantity: '' }], isRepeat: false });
  });

  it('a second scan adds 1 to counted items and leaves a weight alone', () => {
    expect(addTransferProduct([{ productId: 'bacon', quantity: '2' }], BACON)).toEqual({ lines: [{ productId: 'bacon', quantity: '3' }], isRepeat: true });
    expect(addTransferProduct([{ productId: 'ribs', quantity: '2' }], RIBS)).toEqual({ lines: [{ productId: 'ribs', quantity: '2' }], isRepeat: true });
  });
});

describe('checkTransferLine', () => {
  it('works out what is left', () => {
    expect(checkTransferLine(RIBS, '4', true)).toEqual({ isOver: false, left: 5000 });
    expect(checkTransferLine(BACON, '24', true).left).toBe(0);
  });

  it('stops sending more than is on hand, but lets a request be larger', () => {
    expect(checkTransferLine(BACON, '30', true)).toMatchObject({ isOver: true, error: expect.stringContaining('Only 24') });
    expect(checkTransferLine(BACON, '30', false).error).toBeUndefined();
  });

  it('refuses blank quantities and products that are gone', () => {
    expect(checkTransferLine(RIBS, '', true).error).toBeTruthy();
    expect(checkTransferLine(undefined, '1', true).error).toBe('Remove this product');
  });
});
