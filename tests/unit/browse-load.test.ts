import { beforeEach, describe, expect, it, vi } from 'vitest';

const { branch, svc } = vi.hoisted(() => ({
  branch: { currentBranch: vi.fn() },
  svc: { getCategoryPage: vi.fn(), getShopProduct: vi.fn() },
}));
vi.mock('../../app/(browse)/_lib/branch', () => branch);
vi.mock('../../services/shop', () => svc);

import { loadCategory, loadProduct } from '../../app/(browse)/_lib/load';

beforeEach(() => vi.clearAllMocks());

describe('browse page loaders', () => {
  it('no offered branch → null, no crash, no query', async () => {
    branch.currentBranch.mockResolvedValue(null);
    await expect(loadCategory('pork')).resolves.toBeNull();
    await expect(loadProduct('22222222-2222-4222-8222-222222222222')).resolves.toBeNull();
    expect(svc.getCategoryPage).not.toHaveBeenCalled();
    expect(svc.getShopProduct).not.toHaveBeenCalled();
  });

  it('uses the current branch', async () => {
    branch.currentBranch.mockResolvedValue({ id: 'b1', code: 'D', name: 'Digos' });
    svc.getCategoryPage.mockResolvedValue({ category: {} });
    await loadCategory('pork');
    expect(svc.getCategoryPage).toHaveBeenCalledWith('b1', 'pork');
  });
});
