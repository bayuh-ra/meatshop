import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma, h, storage } = vi.hoisted(() => ({
  prisma: { $transaction: (fn: (tx: unknown) => unknown) => fn('tx') },
  h: {
    findProductsForList: vi.fn(),
    findProductForEdit: vi.fn(),
    findCategory: vi.fn(),
    findOfferedCutIds: vi.fn(),
    updateProductRow: vi.fn(),
    setProductCategory: vi.fn(),
    setProductCutOptions: vi.fn(),
    findBranchProduct: vi.fn(),
    setAvailability: vi.fn(),
    countPhotos: vi.fn(),
    insertPhoto: vi.fn(),
    findPhoto: vi.fn(),
    deletePhotoRow: vi.fn(),
    setPhotoOrder: vi.fn(),
  },
  storage: { deleteCatalogPhoto: vi.fn(), catalogPhotoUrl: (k: string) => `https://cdn/${k}` },
}));
vi.mock('../../lib/db', () => ({ prisma }));
vi.mock('../../prisma/helper/product', () => h);
vi.mock('../../lib/storage', () => storage);

import { addPhoto, removePhoto, setOnline, updateProduct } from '../../services/products';
import { updateProductSchema } from '../../schema/product';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';

const admin: SessionUser = { id: 'admin', email: 'a@x.com', userType: 'admin', status: 'active', roleId: 'r', branchId: null, roleScope: 'all_branches' };
const manager: SessionUser = { id: 'mgr', email: 'm@x.com', userType: 'branch_staff', status: 'active', roleId: 'r2', branchId: 'b1', roleScope: 'own_branch' };
const CAT = '0196f0a0-0000-7000-8000-000000000001';
const CUT = '0196f0a0-0000-7000-8000-0000000000c1';

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}
const sellable = (o: Record<string, unknown> = {}) => ({ priceCents: 29000, product: { isActive: true, _count: { productCategories: 1 } }, ...o });

beforeEach(() => {
  vi.clearAllMocks();
  h.findProductForEdit.mockResolvedValue({ id: 'p1', soldByWeight: true, categoryId: CAT });
  h.findCategory.mockResolvedValue({ id: CAT, parentId: null });
  h.findOfferedCutIds.mockResolvedValue([CUT]);
  h.updateProductRow.mockResolvedValue({ id: 'p1' });
  h.findBranchProduct.mockResolvedValue(sellable());
  h.countPhotos.mockResolvedValue(0);
  h.insertPhoto.mockResolvedValue({ id: 'ph1' });
});

describe('setOnline', () => {
  it('lets a branch manager switch their own branch', async () => {
    await setOnline(manager, 'p1', 'b1', true);
    expect(h.setAvailability).toHaveBeenCalledWith('p1', 'b1', true, 'mgr', 'tx');
  });

  it('refuses a branch manager on another branch', async () => {
    const err = await failure(setOnline(manager, 'p1', 'b2', true));
    expect([err.status, err.message]).toEqual([403, 'You can only change your own branch']);
    expect(h.setAvailability).not.toHaveBeenCalled();
  });

  it('lets an admin switch any branch', async () => {
    await setOnline(admin, 'p1', 'b2', true);
    expect(h.setAvailability).toHaveBeenCalledWith('p1', 'b2', true, 'admin', 'tx');
  });

  it.each([
    [sellable({ priceCents: 0 }), 'Price is ₱0'],
    [sellable({ product: { isActive: false, _count: { productCategories: 1 } } }), 'Inactive in iBS'],
    [sellable({ product: { isActive: true, _count: { productCategories: 0 } } }), 'Pick a category first'],
  ])('refuses going online when not sellable (%#)', async (row, message) => {
    h.findBranchProduct.mockResolvedValue(row);
    const err = await failure(setOnline(admin, 'p1', 'b1', true));
    expect([err.status, err.code, err.message]).toEqual([409, 'NOT_SELLABLE', message]);
  });

  it('always allows going offline', async () => {
    h.findBranchProduct.mockResolvedValue(sellable({ priceCents: 0 }));
    await setOnline(admin, 'p1', 'b1', false);
    expect(h.setAvailability).toHaveBeenCalledWith('p1', 'b1', false, 'admin', 'tx');
  });

  it('404s when the product is not at that branch', async () => {
    h.findBranchProduct.mockResolvedValue(null);
    expect((await failure(setOnline(admin, 'p1', 'b1', true))).status).toBe(404);
  });
});

describe('updateProduct', () => {
  const upd = (o: Record<string, unknown>) => updateProduct(admin, 'p1', updateProductSchema.parse(o));

  it('saves website fields', async () => {
    await upd({ name: 'Pork Ribs', description: 'Fresh', weightChoicesG: [1000, 500] });
    expect(h.updateProductRow).toHaveBeenCalledWith('p1', { name: 'Pork Ribs', description: 'Fresh', weightChoicesG: [500, 1000], updatedById: 'admin' }, 'tx');
  });

  it('refuses weight fields on a piece product', async () => {
    h.findProductForEdit.mockResolvedValue({ id: 'p1', soldByWeight: false, categoryId: CAT });
    const err = await failure(upd({ minWeightG: 500 }));
    expect([err.status, err.message]).toEqual([400, 'Only for products sold by weight']);
  });

  it('refuses a cut not offered on the category', async () => {
    h.findOfferedCutIds.mockResolvedValue([]);
    const err = await failure(upd({ cutOptionIds: [CUT] }));
    expect([err.status, err.message]).toEqual([400, 'Cut not offered on this category']);
  });

  it('checks cuts against the top-level of a subcategory', async () => {
    h.findCategory.mockResolvedValue({ id: CAT, parentId: 'top' });
    await upd({ cutOptionIds: [CUT] });
    expect(h.findOfferedCutIds).toHaveBeenCalledWith('top', [CUT], 'tx');
    expect(h.setProductCutOptions).toHaveBeenCalledWith('p1', [CUT], 'tx');
  });

  it('sets the category', async () => {
    await upd({ categoryId: CAT });
    expect(h.setProductCategory).toHaveBeenCalledWith('p1', CAT, 'tx');
  });

  it('refuses a missing category', async () => {
    h.findCategory.mockResolvedValue(null);
    expect((await failure(upd({ categoryId: CAT }))).status).toBe(400);
  });

  it('404s an unknown product', async () => {
    h.findProductForEdit.mockResolvedValue(null);
    expect((await failure(upd({ name: 'X' }))).status).toBe(404);
  });
});

describe('updateProductSchema', () => {
  it('refuses iBS fields', () => {
    const r = updateProductSchema.safeParse({ name: 'X', priceCents: 1 });
    expect(r.error?.issues[0].message).toBe("This comes from iBS and can't be edited here");
  });
  it('needs something to update', () => expect(updateProductSchema.safeParse({}).success).toBe(false));
  it('caps weight choices at 8', () => expect(updateProductSchema.safeParse({ weightChoicesG: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => n * 100) }).success).toBe(false));
  it('bounds weights 50–20,000 g', () => {
    expect(updateProductSchema.safeParse({ minWeightG: 49 }).success).toBe(false);
    expect(updateProductSchema.safeParse({ minWeightG: 20001 }).success).toBe(false);
  });
});

describe('photos', () => {
  it('refuses a fifth photo', async () => {
    h.countPhotos.mockResolvedValue(4);
    const err = await failure(addPhoto(admin, 'p1', 'products/x.jpg'));
    expect([err.status, err.message]).toEqual([400, 'Up to 4 photos']);
  });

  it('adds a photo at the end', async () => {
    h.countPhotos.mockResolvedValue(2);
    await addPhoto(admin, 'p1', 'products/x.jpg');
    expect(h.insertPhoto).toHaveBeenCalledWith({ productId: 'p1', storageKey: 'products/x.jpg', url: 'https://cdn/products/x.jpg', sortOrder: 2 }, 'tx');
  });

  it('deletes the stored file after the row', async () => {
    h.findPhoto.mockResolvedValue({ id: 'ph1', productId: 'p1', storageKey: 'products/x.jpg' });
    await removePhoto(admin, 'p1', 'ph1');
    expect(h.deletePhotoRow).toHaveBeenCalledWith('ph1', 'tx');
    expect(storage.deleteCatalogPhoto).toHaveBeenCalledWith('products/x.jpg');
  });

  it('404s a photo of another product', async () => {
    h.findPhoto.mockResolvedValue({ id: 'ph1', productId: 'other', storageKey: 'k' });
    expect((await failure(removePhoto(admin, 'p1', 'ph1'))).status).toBe(404);
  });
});
