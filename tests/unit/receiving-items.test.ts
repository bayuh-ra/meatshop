import { describe, expect, it } from 'vitest';
import { itemAmounts, itemNames } from '../../lib/receiving-items';

const items = [
  { name: 'Pork Chop', quantity: 58000, unit: 'kg' as const },
  { name: 'Pork Pata', quantity: 12, unit: 'pack' as const },
  { name: 'Atay', quantity: 2500, unit: 'kg' as const },
];

describe('receiving item text', () => {
  it('names the first two products and counts the rest', () => {
    expect(itemNames(items)).toBe('Pork Chop, Pork Pata +1');
    expect(itemNames(items.slice(0, 2))).toBe('Pork Chop, Pork Pata');
    expect(itemNames([])).toBe('No products');
  });

  it('lists every amount with its product', () => {
    expect(itemAmounts(items)).toBe('58 kg Pork Chop · 12 packs Pork Pata · 2.5 kg Atay');
  });
});
