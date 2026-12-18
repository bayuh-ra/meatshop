import { describe, expect, it } from 'vitest';
import { looksLikeBarcode, matchCode, searchProducts } from '../../lib/product-search';

const p = (no: string, name: string, barcode: string | null = null) => ({ name, sku: `Item-${no}`, barcode });
const RIBS = p('00001', 'Beef Ribs');
const BACON = p('00002', 'Bacon Cut 500g', '4800000000017');
const HOTDOG = p('00003', 'Hotdog Jumbo', '4800000000024');
const ALL = [RIBS, BACON, HOTDOG];

describe('finding products', () => {
  it('searches name, item code and barcode, with words in any order', () => {
    expect(searchProducts(ALL, 'ribs beef')).toEqual([RIBS]);
    expect(searchProducts(ALL, 'item-00002')).toEqual([BACON]);
    expect(searchProducts(ALL, '00024')).toEqual([HOTDOG]);
    expect(searchProducts(ALL, '  ')).toEqual([]);
  });

  it('matches a whole barcode or item code only', () => {
    expect(matchCode(ALL, ' 4800000000017 ')).toEqual([BACON]);
    expect(matchCode(ALL, 'ITEM-00001')).toEqual([RIBS]);
    expect(matchCode(ALL, '48000000000')).toEqual([]);
    expect(matchCode(ALL, '')).toEqual([]);
  });

  it('returns every product that shares a barcode', () => {
    const twin = p('00004', 'Bacon Twin', '4800000000017');
    expect(matchCode([...ALL, twin], '4800000000017')).toEqual([BACON, twin]);
  });

  it('tells a scanned barcode from typed words', () => {
    expect(looksLikeBarcode('4800000000017')).toBe(true);
    expect(looksLikeBarcode('500')).toBe(false);
    expect(looksLikeBarcode('bacon 500')).toBe(false);
  });
});
