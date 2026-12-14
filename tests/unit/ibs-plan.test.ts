import { describe, expect, it } from 'vitest';
import type { IbsItem } from '../../lib/ibs/parse-items';
import { planImport, titleCase, type ClassMap, type ExistingProduct } from '../../lib/ibs/plan-import';

const item = (o: Partial<IbsItem> = {}): IbsItem => ({
  code: 'Item-00143', posName: 'RIBS PORK', posClass: 'PORK', unit: 'kg', priceCents: 29000, taxCode: 'NV',
  active: true, seniorDiscount: false, barcode: null, reorder: 0, line: 2, ...o,
});
const existing = (o: Partial<ExistingProduct> = {}): ExistingProduct => ({
  id: 'p1', sku: 'Item-00143', posName: 'RIBS PORK', unit: 'kg', priceCents: 29000, posTaxCode: 'NV',
  isActive: true, specialDiscountEligible: false, barcode: null, online: false, ...o,
});
const maps: ClassMap[] = [
  { posClass: 'PORK', categoryId: 'cat-pork', storage: 'fresh', skip: false },
  { posClass: 'LAMAS', categoryId: null, storage: null, skip: true },
];

describe('planImport', () => {
  it('new items go to create', () => {
    const plan = planImport([item()], [], [], maps);
    expect(plan.create.map((i) => i.code)).toEqual(['Item-00143']);
    expect(plan.update).toEqual([]);
  });

  it('identical items count as unchanged', () => {
    const plan = planImport([item()], [], [existing()], maps);
    expect(plan.unchanged).toBe(1);
    expect(plan.update).toEqual([]);
  });

  it('lists a price change', () => {
    const plan = planImport([item({ priceCents: 30000 })], [], [existing()], maps);
    expect(plan.update[0].changes).toEqual([{ field: 'price', from: '₱290.00', to: '₱300.00' }]);
  });

  it('lists name, active, discount, tax and barcode changes', () => {
    const plan = planImport(
      [item({ posName: 'PORK RIBS', active: false, seniorDiscount: true, taxCode: 'VI', barcode: '480' })], [], [existing()], maps,
    );
    expect(plan.update[0].changes.map((c) => c.field)).toEqual(['posName', 'active', 'seniorDiscount', 'tax', 'barcode']);
  });

  it('skips items in a Don\'t import class', () => {
    const plan = planImport([item({ code: 'Item-00017', posClass: 'LAMAS' })], [], [], maps);
    expect(plan.skipped.map((i) => i.code)).toEqual(['Item-00017']);
    expect(plan.create).toEqual([]);
  });

  it('skips existing products of a class marked Don\'t import later', () => {
    const plan = planImport([item({ posClass: 'LAMAS', priceCents: 1 })], [], [existing()], maps);
    expect(plan.skipped).toHaveLength(1);
    expect(plan.update).toEqual([]);
    expect(plan.notInFile).toEqual([]);
  });

  it('reports unmapped classes once each', () => {
    const plan = planImport(
      [item({ posClass: 'BEEF' }), item({ code: 'B2', posClass: 'BEEF' }), item({ code: 'F1', posClass: 'FROZEN' })], [],
      [], [...maps, { posClass: 'FROZEN', categoryId: null, storage: 'frozen', skip: false }],
    );
    expect(plan.unmappedClasses).toEqual(['BEEF', 'FROZEN']);
  });

  it('an online product priced 0 goes offline', () => {
    const plan = planImport([item({ priceCents: 0 })], [], [existing({ online: true })], maps);
    expect(plan.goOffline).toEqual([{ id: 'p1', sku: 'Item-00143', reason: 'price_zero' }]);
  });

  it('an online product made inactive goes offline', () => {
    const plan = planImport([item({ active: false })], [], [existing({ online: true })], maps);
    expect(plan.goOffline).toEqual([{ id: 'p1', sku: 'Item-00143', reason: 'inactive' }]);
  });

  it('an offline product priced 0 does not go offline', () => {
    expect(planImport([item({ priceCents: 0 })], [], [existing()], maps).goOffline).toEqual([]);
  });

  it('warns about a ₱1 placeholder price', () => {
    const plan = planImport([item({ priceCents: 100 })], [], [], maps);
    expect(plan.warnings).toEqual([{ sku: 'Item-00143', message: 'Price ₱1.00 looks like a placeholder' }]);
  });

  it('lists products missing from the file', () => {
    const plan = planImport([], [], [existing()], maps);
    expect(plan.notInFile).toEqual([{ id: 'p1', sku: 'Item-00143' }]);
  });

  it('does not list a product whose row had an error as missing', () => {
    const plan = planImport([], [{ line: 2, code: 'Item-00143', message: 'Price is not a number' }], [existing()], maps);
    expect(plan.notInFile).toEqual([]);
    expect(plan.errors).toHaveLength(1);
  });

  it('flags a unit change', () => {
    const plan = planImport([item({ unit: 'piece' })], [], [existing()], maps);
    expect(plan.update[0].unitChanged).toBe(true);
    expect(plan.warnings).toEqual([{ sku: 'Item-00143', message: 'Unit changes from kg to piece; weight settings will be cleared' }]);
  });

  it('category set on create only', () => {
    const plan = planImport([item({ posClass: 'PORK', priceCents: 30000 })], [], [existing()], maps);
    expect(plan.update[0].changes.some((c) => (c.field as string) === 'category')).toBe(false);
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
