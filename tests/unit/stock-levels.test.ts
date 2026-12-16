import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ findStockRows: vi.fn() }));
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../prisma/helper/inventory', () => ({
  findStockRows: h.findStockRows, findBatches: vi.fn(), findBranchProduct: vi.fn(), findInventoryBranches: vi.fn(), updateReorderPoint: vi.fn(),
}));

import { listStockLevels } from '../../services/inventory/levels';
import type { SessionUser } from '../../lib/auth/session';

const BRANCH = '11111111-1111-4111-8111-111111111111';
const actor = { id: 'a', userType: 'branch_staff', status: 'active', branchId: BRANCH, role: { scope: 'own_branch' } } as unknown as SessionUser;
const row = (product: object) => ({
  id: 'bp1', reorderPoint: 0, inventoryBatches: [], product: { id: 'p1', sku: 'Item-1', name: 'Bacon', unit: 'pack', productCategories: [], ...product },
});

describe('listStockLevels', () => {
  beforeEach(() => vi.clearAllMocks());

  it('gives the barcode and first photo, so receiving can scan and show products', async () => {
    h.findStockRows.mockResolvedValue([row({ barcode: '480', productImages: [{ url: 'https://x/1.jpg' }] }), row({ barcode: null, productImages: [] })]);
    const rows = await listStockLevels(actor, BRANCH);
    expect(rows.map((r) => [r.barcode, r.photoUrl])).toEqual([['480', 'https://x/1.jpg'], [null, null]]);
  });

  it("refuses another branch's stock", async () => {
    await expect(listStockLevels(actor, '22222222-2222-4222-8222-222222222222')).rejects.toMatchObject({ status: 403 });
    expect(h.findStockRows).not.toHaveBeenCalled();
  });
});
