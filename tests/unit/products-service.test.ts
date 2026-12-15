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
    findBranchProducts: vi.fn(),
    lockProducts: vi.fn(),
    setAvailabilityMany: vi.fn(),
    lockProduct: vi.fn(),
    setAvailability: vi.fn(),
    countPhotos: vi.fn(),
    insertPhoto: vi.fn(),
    findPhoto: vi.fn(),
    deletePhotoRow: vi.fn(),
    setPhotoOrder: vi.fn(),
    setProductOffline: vi.fn(),
    lockProductImport: vi.fn(),
    findProductSkus: vi.fn(),
    lockProductForDelete: vi.fn(),
    findProductForDelete: vi.fn(),
    recordProductDelete: vi.fn(),
    deleteProductRows: vi.fn(),
    findActiveBranchIds: vi.fn(),
    setRestockLevel: vi.fn(),
    insertProducts: vi.fn(),
    insertProductCategories: vi.fn(),
  },
  storage: { deleteCatalogPhoto: vi.fn(), catalogPhotoUrl: (k: string) => `https://cdn/${k}` },
}));
vi.mock('../../lib/db', () => ({ prisma }));
vi.mock('../../prisma/helper/product', () => h);
vi.mock('../../lib/storage', () => storage);
const { br } = vi.hoisted(() => ({ br: { addBranchRows: vi.fn(), addLocationRows: vi.fn(), assertWithinLimit: vi.fn() } }));
vi.mock('../../services/product-rows', async (orig) => ({ ...(await orig<object>()), ...br }));

import { addPhoto, createProduct, deleteProduct, removePhoto, setOnline, setOnlineMany, updateProduct } from '../../services/products';
import { createProductSchema, updateProductSchema } from '../../schema/product';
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
  h.findProductForEdit.mockResolvedValue({ id: 'p1', unit: 'kg', soldByWeight: true, weightChoicesG: [500], minWeightG: null, categoryId: CAT });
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
    [sellable({ priceCents: 0 }), 'Set a real price in Price Lists first'],
    [sellable({ priceCents: 100 }), 'Set a real price in Price Lists first'],
    [sellable({ product: { isActive: false, _count: { productCategories: 1 } } }), 'This product is inactive'],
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

describe('setOnlineMany', () => {
  const at = (productId: string, o: Record<string, unknown> = {}) => ({ ...sellable(), productId, isAvailable: false, ...o });
  const named = (name: string, isActive: boolean) => ({ product: { name, isActive, _count: { productCategories: 1 } } });

  it('shows the ones that can be sold and names the rest', async () => {
    h.findBranchProducts.mockResolvedValue([at('p1', named('Ribs', true)), at('p2', named('Lamas', false)), at('p3', { ...named('Belly', true), isAvailable: true })]);
    expect(await setOnlineMany(admin, 'b1', ['p1', 'p2', 'p3'], true)).toEqual({ changed: 1, skipped: [{ name: 'Lamas', reason: 'This product is inactive' }] });
    expect(h.setAvailabilityMany).toHaveBeenCalledWith(['p1'], 'b1', true, 'admin', 'tx');
  });

  it('hides anything, and writes nothing when all are hidden already', async () => {
    h.findBranchProducts.mockResolvedValue([at('p2', { ...named('Lamas', false), isAvailable: true })]);
    expect(await setOnlineMany(manager, 'b1', ['p2'], false)).toEqual({ changed: 1, skipped: [] });
    h.setAvailabilityMany.mockClear();
    h.findBranchProducts.mockResolvedValue([at('p2', named('Lamas', false))]);
    expect((await setOnlineMany(manager, 'b1', ['p2'], false)).changed).toBe(0);
    expect(h.setAvailabilityMany).not.toHaveBeenCalled();
  });

  it('refuses another branch', async () => {
    expect((await failure(setOnlineMany(manager, 'b2', ['p1'], true))).status).toBe(403);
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
    expect([err.status, err.message]).toEqual([400, 'Only for products sold per kilo']);
  });

  it('checks the minimum weight against the saved choices', async () => {
    expect((await failure(upd({ minWeightG: 600 }))).fields).toEqual({ minWeightG: ['A weight choice is below the minimum weight'] });
    await upd({ minWeightG: 500 });
    expect(h.updateProductRow).toHaveBeenCalledWith('p1', { minWeightG: 500, updatedById: 'admin' }, 'tx');
  });

  it("refuses another branch's price from branch staff", async () => {
    const b2 = '0196f0a0-0000-7000-8000-0000000000b2';
    const err = await failure(updateProduct(manager, 'p1', updateProductSchema.parse({ branches: [{ branchId: b2, oldCents: 1, restockLevel: '1' }] })));
    expect(err.status).toBe(403);
    expect(h.setRestockLevel).not.toHaveBeenCalled();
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

  it('saves the receipt name, barcode, tax code and discount', async () => {
    await upd({ posName: ' RIBS ', barcode: ' ', posTaxCode: 'NV', specialDiscountEligible: true });
    expect(h.updateProductRow).toHaveBeenCalledWith('p1', { posName: 'RIBS', barcode: null, posTaxCode: 'NV', specialDiscountEligible: true, updatedById: 'admin' }, 'tx');
  });

  it('switching Active off takes it offline at every branch; on does not put it online', async () => {
    await upd({ isActive: false });
    expect(h.setProductOffline).toHaveBeenCalledWith('p1', 'admin', 'tx');
    h.setProductOffline.mockClear();
    await upd({ isActive: true });
    expect(h.setProductOffline).not.toHaveBeenCalled();
    expect(h.setAvailability).not.toHaveBeenCalled();
  });

  it('404s an unknown product', async () => {
    h.findProductForEdit.mockResolvedValue(null);
    expect((await failure(upd({ name: 'X' }))).status).toBe(404);
  });
});

describe('createProduct', () => {
  const input = { posName: 'PORK BELLY', name: 'Pork Belly', categoryId: CAT, storage: 'fresh', unit: 'kg', price: '380' };
  const add = (o: Record<string, unknown> = {}) => createProduct(admin, createProductSchema.parse({ ...input, ...o }));
  beforeEach(() => {
    h.findProductSkus.mockResolvedValue(['Item-00199', 'KCP', 'Item-00201']);
    h.findActiveBranchIds.mockResolvedValue(['b1', 'b2']);
    h.insertProducts.mockResolvedValue(new Map([['Item-00200', 'new1']]));
  });

  it('saves it active, offline at every active branch, at the given price', async () => {
    expect(await add({ barcode: '480', size: '' })).toEqual({ id: 'new1', sku: 'Item-00200' });
    expect(h.insertProducts).toHaveBeenCalledWith([expect.objectContaining({
      sku: 'Item-00200', posName: 'PORK BELLY', name: 'Pork Belly', unit: 'kg', soldByWeight: true, storage: 'fresh', isActive: true,
      barcode: '480', size: null, specialDiscountEligible: false, createdById: 'admin', updatedById: 'admin',
    })], 'tx');
    expect(h.insertProductCategories).toHaveBeenCalledWith([{ productId: 'new1', categoryId: CAT }], 'tx');
    expect(br.addBranchRows).toHaveBeenCalledWith([
      { productId: 'new1', branchId: 'b1', priceCents: 38000, reorderPoint: 0, isAvailable: false },
      { productId: 'new1', branchId: 'b2', priceCents: 38000, reorderPoint: 0, isAvailable: false },
    ], 'admin', 'tx');
    expect(br.addLocationRows).toHaveBeenCalledWith(['new1'], 'admin', 'tx');
    expect(br.assertWithinLimit).toHaveBeenCalledWith(1, 'tx');
  });

  it('picks the code itself, after the lock, whatever the browser sends', async () => {
    expect(await add({ sku: 'Item-00777' })).toEqual({ id: 'new1', sku: 'Item-00200' });
    expect(h.lockProductImport.mock.invocationCallOrder[0]).toBeLessThan(h.findProductSkus.mock.invocationCallOrder[0]);
  });

  it('refuses a deleted category and a shop with no open branch', async () => {
    h.findCategory.mockResolvedValue(null);
    expect((await failure(add())).fields).toHaveProperty('categoryId');
    h.findCategory.mockResolvedValue({ id: CAT, parentId: null });
    h.findActiveBranchIds.mockResolvedValue([]);
    expect((await failure(add())).code).toBe('NO_BRANCH');
  });

  it.each([
    [{ price: '1' }, 'price', 'Enter a price above ₱1'],
    [{ price: 'abc' }, 'price', 'Price is not a number'],
    [{ posName: '' }, 'posName', 'Enter the receipt name'],
    [{ name: '' }, 'name', 'Enter a display name'],
    [{ categoryId: '' }, 'categoryId', 'Pick a category'],
    [{ unit: 'box' }, 'unit', 'Pick how it is sold'],
  ])('checks %o', (o, field, message) => {
    const r = createProductSchema.safeParse({ ...input, ...o });
    expect(r.error?.issues.map((i) => [i.path[0], i.message])).toEqual([[field, message]]);
  });
});

describe('deleteProduct', () => {
  const unused = { orders: 0, deliveries: 0, movements: 0, transfers: 0, counts: 0, discounts: 0 };
  const row = (used = {}) => ({ id: 'p1', sku: 'Item-00021', name: 'Batikolon', posName: 'BATIKOLON', photoKeys: ['products/a.jpg', 'products/b.jpg'], used: { ...unused, ...used } });

  it('removes the product, writes it in the activity log and deletes the photo files', async () => {
    h.findProductForDelete.mockResolvedValue(row());
    expect(await deleteProduct(admin, 'p1')).toEqual({ id: 'p1' });
    expect(h.recordProductDelete).toHaveBeenCalledWith('admin', { id: 'p1', sku: 'Item-00021', name: 'Batikolon', posName: 'BATIKOLON' }, 'tx');
    expect(h.deleteProductRows).toHaveBeenCalledWith('p1', 'tx');
    expect(storage.deleteCatalogPhoto.mock.calls).toEqual([['products/a.jpg'], ['products/b.jpg']]);
    expect(h.lockProductForDelete.mock.invocationCallOrder[0]).toBeLessThan(h.findProductForDelete.mock.invocationCallOrder[0]);
  });

  it.each([
    [{ orders: 1 }, '1 order'],
    [{ deliveries: 2 }, '2 deliveries'],
    [{ transfers: 1 }, '1 transfer'],
    [{ counts: 3 }, '3 physical counts'],
    [{ discounts: 1 }, '1 discount'],
    [{ deliveries: 1, movements: 4 }, '1 delivery and 4 stock movements'],
    [{ orders: 2, deliveries: 1, movements: 3 }, '2 orders, 1 delivery and 3 stock movements'],
  ])('refuses a product with %o', async (used, text) => {
    h.findProductForDelete.mockResolvedValue(row(used));
    const err = await failure(deleteProduct(admin, 'p1'));
    expect([err.status, err.code, err.message]).toEqual([409, 'IN_USE', `Batikolon has ${text}, so it can't be deleted. Switch it to Inactive instead.`]);
    expect(h.deleteProductRows).not.toHaveBeenCalled();
    expect(storage.deleteCatalogPhoto).not.toHaveBeenCalled();
  });

  it('answers 404 when it is already gone, and still succeeds when a photo file cannot be deleted', async () => {
    h.findProductForDelete.mockResolvedValue(null);
    expect((await failure(deleteProduct(admin, 'p1'))).status).toBe(404);
    h.findProductForDelete.mockResolvedValue(row());
    storage.deleteCatalogPhoto.mockRejectedValueOnce(new Error('storage down'));
    expect(await deleteProduct(admin, 'p1')).toEqual({ id: 'p1' });
  });
});

describe('updateProductSchema', () => {
  it.each([['sku'], ['unit'], ['soldByWeight']])('refuses %s', (k) =>
    expect(updateProductSchema.safeParse({ name: 'X', [k]: 'x' }).error?.issues[0].message).toBe("This can't be changed after the product is saved"));
  it('refuses a price', () =>
    expect(updateProductSchema.safeParse({ name: 'X', priceCents: 1 }).error?.issues[0].message).toBe('Change prices in Price Lists'));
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
