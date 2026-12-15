import { describe, expect, it } from 'vitest';
import { checkRow, guessCategory, guessStorage, parsePrice, startRows, titleCase } from '../../lib/ibs/plan-import';
import type { ImportRow } from '../../types/product';

describe('guessCategory', () => {
  it.each([
    ['BEEF', 'BEEF UNOD', 'Beef'],
    ['PORK', 'RIBS PORK', 'Pork'],
    ['FROZEN JOWL', 'JOWL', 'Pork'],
    ['MANOK', 'ATAY', 'Chicken'],
    ['MANOK', 'MARINATED CHICKEN', 'Chicken'],
    ['CHORIZO', 'CHORIZO DE CEBU', 'Processed'],
    ['RICE', 'DD 10KG', 'Rice'],
    ['DOGFOOD', 'PEDIGREE', 'Pet food'],
    ['FROZEN', 'KRUNCHY CHICKEN POPPERS 450g', 'Processed'],
    ['FROZEN', 'beefies 1kg', 'Processed'],
    ['FROZEN', 'CHICKEN NUGGETS', 'Processed'],
    ['JMS PRODUCT', 'TOCINO JMS', 'Processed'],
    ['FROZEN', 'CHICKEN WINGS', 'Chicken'],
    ['FROZEN', 'BEEF CUBES', 'Beef'],
    ['FROZEN', 'CHAMPION 250G', null],
    ['FROZEN', 'HAMBURGER BUN', null],
  ])('%s / %s → %s', (cls, name, out) => expect(guessCategory(cls, name, 10000)).toBe(out));

  it('gives ₱1 and ₱0 items no category, whatever the class', () => {
    expect(guessCategory('LAMAS', 'LAMAS', 100)).toBeNull();
    expect(guessCategory('BEEF', 'BEEF', 0)).toBeNull();
  });
});

describe('guessStorage', () => {
  it.each([['FROZEN', 'frozen'], ['JMS PRODUCT', 'frozen'], ['RICE', 'shelf'], ['dogfood', 'shelf'], ['PORK', 'fresh'], ['ANYTHING', 'fresh']])('%s → %s', (cls, out) =>
    expect(guessStorage(cls)).toBe(out));
});

describe('parsePrice', () => {
  it.each([['290', 29000], ['290.5', 29050], [' 180.0000 ', 18000], ['0', 0], ['1000000', 100_000_000], ['1,200.00', 120_000], ['12,345', 1_234_500]])('%s is fine', (t, cents) => expect(parsePrice(t)).toEqual({ cents }));
  it.each([['', 'Enter a price'], ['abc', 'Price is not a number'], ['-5', 'Price is not a number'], ['1,50', 'Price is not a number'], ['250.505', 'Use up to 2 decimals'], ['1000000.01', 'Use ₱1,000,000 or less']])(
    '"%s" → %s', (t, problem) => expect(parsePrice(t)).toEqual({ problem }));
});

const draft = { name: 'Ribs Pork', price: '290.00', unit: 'kg' as const, storage: 'fresh' as const, categoryId: null, newCategoryName: 'Pork' as const };

describe('checkRow', () => {
  it('accepts a complete row', () => expect(checkRow(draft, false)).toEqual({ problems: [], notices: [], active: true }));
  it('lists everything that must be fixed', () =>
    expect(checkRow({ ...draft, name: ' ', price: '', unit: null, newCategoryName: null }, false).problems).toEqual([
      'Enter a name', 'Enter a price', 'Pick a UOM', 'Pick a category',
    ]));
  it('refuses a name over 80 characters', () => expect(checkRow({ ...draft, name: 'x'.repeat(81) }, false).problems).toEqual(['Use 80 characters or fewer for the name']));
  it('₱1 is only a notice, and needs no category', () =>
    expect(checkRow({ ...draft, price: '1', newCategoryName: null }, false)).toEqual({ problems: [], notices: ['₱1 or less: imported as inactive'], active: false }));
  it('a real price makes a ₱1 item active again', () => expect(checkRow({ ...draft, price: '55' }, false).active).toBe(true));
  it('an item inactive in iBS stays inactive at any price', () =>
    expect(checkRow({ ...draft, newCategoryName: null }, true)).toEqual({ problems: [], notices: ['Inactive in iBS: imported as inactive'], active: false }));
});

const row = (o: Partial<ImportRow> = {}): ImportRow => ({
  code: 'A1', posName: 'RIBS PORK', name: 'Ribs Pork', price: '290.00', unit: 'kg', storage: 'fresh', category: 'Pork', inactiveInIbs: false, ...o,
});

describe('startRows', () => {
  it('uses an existing top-level category with the same name in any case', () => {
    const [r] = startRows([row()], [{ id: 'sub', name: 'Pork', parentId: 'x' }, { id: 'c1', name: 'PORK', parentId: null }], true);
    expect(r).toMatchObject({ categoryId: 'c1', newCategoryName: null, include: true, flagged: false });
  });
  it('plans a new category when there is none', () => {
    expect(startRows([row()], [], true)[0]).toMatchObject({ categoryId: null, newCategoryName: 'Pork', flagged: false });
  });
  it('asks for a category when the user cannot create one', () => {
    expect(startRows([row()], [], false)[0]).toMatchObject({ categoryId: null, newCategoryName: null, flagged: true });
  });
  it('flags notices and problems', () => {
    expect(startRows([row({ price: '1.00', category: null }), row({ unit: null }), row()], [], true).map((r) => r.flagged)).toEqual([true, true, false]);
  });
});

describe('titleCase', () => {
  it.each([
    ['RIBS PORK', 'Ribs Pork'],
    ['DD 10KG', 'DD 10kg'],
    ['TJ CHEESEDOG 230G', 'TJ Cheesedog 230g'],
    ['beefies 1kg', 'Beefies 1kg'],
    ['WINNER COOKED HAM 250 GRAMS', 'Winner Cooked Ham 250 Grams'],
  ])('%s → %s', (input, out) => expect(titleCase(input)).toBe(out));
});
