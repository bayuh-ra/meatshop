import { describe, expect, it } from 'vitest';
import { PRESET_COLORS, coloursInUse, toHex6 } from '../../app/internal/catalog/categories/_components/category-colors';

const cat = (id: string, color: string | null, parentId: string | null = null) => ({ id, color, parentId });

describe('toHex6', () => {
  it('lowercases a 6-digit code', () => expect(toHex6('#C8151D')).toBe('#c8151d'));
  it('expands a 3-digit code', () => expect(toHex6('#AbC')).toBe('#aabbcc'));
  it('returns null for anything else', () => {
    for (const v of ['', '#', '#12', '#12345', '#1234567', 'red', '#12345g']) expect(toHex6(v)).toBeNull();
  });
});

describe('coloursInUse', () => {
  it('lists colours other top-level categories use, once each, skipping presets', () => {
    const rows = [cat('a', '#123456'), cat('b', '#123456'), cat('c', PRESET_COLORS[0].hex), cat('d', '#abcdef')];
    expect(coloursInUse(rows, null)).toEqual(['#123456', '#abcdef']);
  });
  it('leaves out the category being edited and subcategories', () => {
    const rows = [cat('a', '#123456'), cat('b', '#abcdef'), cat('s', null, 'a')];
    expect(coloursInUse(rows, 'a')).toEqual(['#abcdef']);
  });
});
