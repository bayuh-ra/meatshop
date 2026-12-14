import { describe, expect, it } from 'vitest';
import { shopBranchSchema, shopSearchSchema, UNIT_LABEL } from '../../schema/shop';

describe('shop schemas', () => {
  it('branch id must be a uuid', () => {
    expect(shopBranchSchema.safeParse({ branchId: 'abc' }).success).toBe(false);
    expect(shopBranchSchema.safeParse({ branchId: '22222222-2222-4222-8222-222222222222' }).success).toBe(true);
  });

  it('search query defaults to empty and caps at 80 characters', () => {
    expect(shopSearchSchema.parse({})).toEqual({ q: '' });
    expect(shopSearchSchema.parse({ q: '  pork ' })).toEqual({ q: 'pork' });
    expect(shopSearchSchema.safeParse({ q: 'x'.repeat(81) }).success).toBe(false);
  });

  it('unit labels', () => {
    expect(UNIT_LABEL).toEqual({ kg: 'kg', piece: 'pc', pack: 'pack', tray: 'tray' });
  });
});
