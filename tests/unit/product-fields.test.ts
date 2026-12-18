import { describe, expect, it } from 'vitest';
import { marginPercent } from '../../lib/margin';
import { locationSchema, updateLocationSchema } from '../../schema/branch';
import { createProductSchema, updateProductSchema } from '../../schema/product';
import { weightChoicesSchema } from '../../schema/weight-choices';

const B1 = '0196f0a0-0000-7000-8000-0000000000b1';
const base = { posName: 'PORK', name: 'Pork', categoryId: '0196f0a0-0000-7000-8000-000000000001', storage: 'fresh', unit: 'kg', price: '380' };
const problems = (o: Record<string, unknown>) => createProductSchema.safeParse({ ...base, ...o }).error?.issues.map((i) => [i.path[0], i.message]);

describe('marginPercent', () => {
  it.each([[40000, 30000, 25], [10000, 12000, -20], [10000, 0, 100]])('%i sold, %i cost is %i%%', (p, c, m) => expect(marginPercent(p, c)).toBeCloseTo(m));
  it.each([[null, 100], [0, 100], [100, null]])('needs both a price and a cost (%s, %s)', (p, c) => expect(marginPercent(p, c)).toBeNull());
});

describe('Add product', () => {
  it('starts as NV with no cost, weights or branch rows', () =>
    expect(createProductSchema.parse(base)).toMatchObject({ price: 38000, costPrice: null, posTaxCode: 'NV', weightChoicesG: [], minWeightG: null, estWeightG: null, branches: [] }));

  it('reads a branch price and restock level in the unit it is sold by', () => {
    const at = (unit: string, restockLevel: string, price = '') => createProductSchema.parse({ ...base, unit, branches: [{ branchId: B1, price, online: true, restockLevel }] }).branches[0];
    expect(at('kg', '2.5')).toEqual({ branchId: B1, price: null, online: true, reorderPoint: 2500 });
    expect(at('pack', '12', '395.50')).toEqual({ branchId: B1, price: 39550, online: true, reorderPoint: 12 });
    expect(at('piece', '0').reorderPoint).toBe(0);
  });

  it.each([
    [{ posTaxCode: 'XX' }, 'posTaxCode', 'Pick a tax code'],
    [{ costPrice: 'abc' }, 'costPrice', 'Cost is not a number'],
    [{ costPrice: '0' }, 'costPrice', 'Enter a cost above 0, or leave it blank'],
    [{ unit: 'pack', weightChoicesG: [500] }, 'weightChoicesG', 'Only for products sold per kilo'],
    [{ unit: 'piece', minWeightG: 500 }, 'minWeightG', 'Only for products sold per kilo'],
    [{ weightChoicesG: [250, 500], minWeightG: 500 }, 'minWeightG', 'A weight choice is below the minimum weight'],
    [{ unit: 'pack', branches: [{ branchId: B1, restockLevel: '1.5' }] }, 'branches', 'Enter a whole number'],
    [{ branches: [{ branchId: B1 }, { branchId: B1 }] }, 'branches', 'Each branch once'],
  ])('refuses %o', (o, field, message) => expect(problems(o)).toEqual([[field, message]]));

  it('says what is wrong with a branch price', () => expect(createProductSchema.safeParse({ ...base, branches: [{ branchId: B1, price: 'abc' }] }).error?.flatten().fieldErrors).toHaveProperty('branches'));
});

describe('editing a product', () => {
  it('clears a blank cost and keeps fields that were not sent out of the save', () => expect(updateProductSchema.parse({ costPrice: '' })).toEqual({ costPrice: null }));
  it('still refuses the unit and a price without its branch', () => {
    expect(updateProductSchema.safeParse({ unit: 'pack' }).success).toBe(false);
    expect(updateProductSchema.safeParse({ price: '400' }).success).toBe(false);
  });
});

describe('weight list and locations', () => {
  it('sorts the list and drops repeats', () => expect(weightChoicesSchema.parse({ choices: [1000, 500, 500] }).choices).toEqual([500, 1000]));
  it.each([[[]], [[10]], [[1.5]], [[30_000]]])('refuses the list %o', (choices) => expect(weightChoicesSchema.safeParse({ choices }).success).toBe(false));
  it('a location needs only a name', () => {
    expect(locationSchema.parse({ name: ' Main warehouse ' })).toEqual({ name: 'Main warehouse' });
    expect(locationSchema.safeParse({ name: ' ' }).success).toBe(false);
    expect(updateLocationSchema.safeParse({}).success).toBe(false);
  });
});
