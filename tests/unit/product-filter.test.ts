import { describe, expect, it } from 'vitest';
import { NO_FILTER, filterFrom, filterQuery, filterRows, hasLook, toRows, type ProductFilter } from '../../app/internal/catalog/products/_components/product-filter';
import type { CategoryRow } from '../../types/category';
import type { ProductRow } from '../../types/product';

const cat = (id: string, sortOrder: number, parentId: string | null = null) => ({ id, name: id, sortOrder, parentId }) as CategoryRow;
// Beef comes second in the customer app order.
const CATS = [cat('beef', 2), cat('pork', 1), cat('belly', 1, 'pork')];

type At = Partial<ProductRow['branches'][number]>;
const product = (name: string, categoryId: string | null, at: At | null = {}, o: Partial<ProductRow> = {}) =>
  ({
    id: name, name, posName: name.toUpperCase(), sku: `Item-${name}`, barcode: null, unit: 'kg', categoryId, basePriceCents: null, photos: [{ id: 'x', url: 'x', sortOrder: 0 }],
    branches: at ? [{ branchId: 'b1', branchName: 'Digos', priceCents: 30000, isAvailable: true, reorderPoint: 2000, onHand: 9000, ...at }] : [],
    ...o,
  }) as ProductRow;

const names = (products: ProductRow[], f: Partial<ProductFilter> = {}) => filterRows(toRows(products, CATS, 'b1'), { ...NO_FILTER, ...f }, CATS).map((r) => r.product.name);

describe('the order', () => {
  const list = [product('Shank', 'beef', { priceCents: 100 }), product('Odd', null, { onHand: 0 }), product('Liempo', 'belly', { priceCents: 900 }), product('Chop', 'pork')];
  it('follows the category order, then the name, with no category last', () => expect(names(list)).toEqual(['Chop', 'Liempo', 'Shank', 'Odd']));
  it('puts the lowest price first', () => expect(names(list, { sort: 'price' })).toEqual(['Shank', 'Liempo', 'Chop', 'Odd']));
  it('puts the most needed restock first, with kilos next to pieces', () => {
    const pack = product('Pack', 'pork', { onHand: 5, reorderPoint: 2 }, { unit: 'pack' }); // 3 above its level
    expect(names([product('Plenty', 'pork', { onHand: 9000 }), pack, product('Short', 'pork', { onHand: 1000 })], { sort: 'stock' })).toEqual(['Short', 'Pack', 'Plenty']);
  });
});

describe('Needs a look', () => {
  const look = (p: ProductRow) => (['out', 'low', 'hidden', 'override', 'nophoto'] as const).filter((k) => hasLook(toRows([p], CATS, 'b1')[0], k));
  it.each([
    ['fine', product('A', 'pork'), []],
    ['no stock', product('A', 'pork', { onHand: 0 }), ['out']],
    ['exactly at the restock level', product('A', 'pork', { onHand: 2000 }), ['low']],
    ['switched off', product('A', 'pork', { isAvailable: false }), ['hidden']],
    ['its own price', product('A', 'pork', {}, { basePriceCents: 29000 }), ['override']],
    ['the base price', product('A', 'pork', {}, { basePriceCents: 30000 }), []],
    ['no photo', product('A', 'pork', {}, { photos: [] }), ['nophoto']],
    ['not at this branch', product('A', 'pork', null), ['out', 'hidden']],
  ])('%s', (_, p, expected) => expect(look(p)).toEqual(expected));
  it('filters the list', () => expect(names([product('A', 'pork'), product('B', 'pork', { onHand: 0 })], { look: 'out' })).toEqual(['B']));
});

describe('search and category', () => {
  const list = [product('Chop', 'pork', {}, { barcode: '4800010' }), product('Liempo', 'belly'), product('Shank', 'beef'), product('Odd', null)];
  it.each([['lie', ['Liempo']], ['ITEM-shank', ['Shank']], ['48000', ['Chop']], ['zzz', []]])('finds %s', (q, expected) => expect(names(list, { q })).toEqual(expected));
  it('a category includes its sub-categories', () => {
    expect(names(list, { categoryId: 'pork' })).toEqual(['Chop', 'Liempo']);
    expect(names(list, { categoryId: 'belly' })).toEqual(['Liempo']);
    expect(names(list, { categoryId: 'none' })).toEqual(['Odd']);
  });
});

describe('the address', () => {
  it('keeps every choice', () => {
    const f: ProductFilter = { q: 'pork', categoryId: 'c1', look: 'low', sort: 'stock', branchId: 'b2' };
    expect(filterFrom(new URLSearchParams(filterQuery(f)))).toEqual(f);
    expect(filterQuery(NO_FILTER)).toBe('');
  });
  it('ignores values it does not know', () => expect(filterFrom(new URLSearchParams('look=x&sort=y'))).toEqual(NO_FILTER));
});
