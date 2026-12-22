import { beforeEach, describe, expect, it, vi } from 'vitest';

const { h } = vi.hoisted(() => ({
  h: {
    findOfferedBranches: vi.fn(), findVisibleTopCategories: vi.fn(), findCategoryIdsWithProducts: vi.fn(),
    findVisibleChildren: vi.fn(), findVisibleChildrenOf: vi.fn(), findCards: vi.fn(), findProductDetail: vi.fn(), findVisibleCategoryBySlug: vi.fn(),
  },
}));
vi.mock('../../prisma/helper/shop', () => h);
vi.mock('../../prisma/helper/banner', () => ({ findActiveBanners: vi.fn() }));
vi.mock('../../lib/storage', () => ({ catalogPhotoUrl: (k: string | null) => k }));

import { listHomeCategories, pickShopBranch } from '../../services/shop';

const top = (id: string) => ({ id, slug: id, name: id, sortOrder: 1, parentId: null });

beforeEach(() => vi.clearAllMocks());

describe('shop service', () => {
  it('home categories load subcategories in one query, not one per category', async () => {
    h.findVisibleTopCategories.mockResolvedValue([top('t1'), top('t2'), top('t3')]);
    h.findCategoryIdsWithProducts.mockResolvedValue(new Set(['c2']));
    h.findVisibleChildrenOf.mockResolvedValue([{ id: 'c2', parentId: 't2' }]);
    const ids = (await listHomeCategories('b1')).map((c) => c.id);
    expect(ids).toEqual(['t2']);
    expect(h.findVisibleChildrenOf).toHaveBeenCalledTimes(1);
    expect(h.findVisibleChildrenOf).toHaveBeenCalledWith(['t1', 't2', 't3']);
    expect(h.findVisibleChildren).not.toHaveBeenCalled();
  });

  it('pickShopBranch picks from an already-loaded list', () => {
    const list = [{ id: '22222222-2222-4222-8222-222222222222', code: 'A', name: 'A' }, { id: '33333333-3333-4333-8333-333333333333', code: 'B', name: 'B' }];
    expect(pickShopBranch(list, list[1].id)).toBe(list[1]);
    expect(pickShopBranch(list, 'garbage')).toBe(list[0]);
    expect(pickShopBranch([], undefined)).toBeNull();
  });
});
