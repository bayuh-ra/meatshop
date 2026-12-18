// Storage locations and the fuller Add product, against a real Postgres (the Neon "test" branch). Everything made here is removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { createProductSchema, updateProductSchema } from '../../schema/product';
import { updateBranch } from '../../services/branches';
import { listInventoryBranches, listStockLevels } from '../../services/inventory/levels';
import { receiveStock } from '../../services/inventory/receiving';
import { testSupplierId } from './test-supplier';
import { actOnTransfer, createTransfer, listTransfers } from '../../services/inventory/transfers';
import { createLocation, updateLocation } from '../../services/locations';
import { listPriceGrid, setPrices } from '../../services/pricing';
import {
  createProduct,
  getProduct,
  listProducts,
  listSellingBranches,
  setOnline,
  setOnlineMany,
  updateProduct,
} from '../../services/products';
import { listOfferedBranches } from '../../services/shop';
import { listWeightChoices, saveWeightChoices } from '../../services/weight-choices';

const TAG = `ZZ loc ${Date.now()}`;
let admin: SessionUser;
let categoryId: string;
let storeId: string;
let locationId: string;
let savedWeights: { value: unknown } | null;

const add = (n: number, o: Record<string, unknown> = {}) =>
  createProduct(
    admin,
    createProductSchema.parse({
      posName: `${TAG} ${n}`,
      name: `${TAG} ${n}`,
      categoryId,
      storage: 'fresh',
      unit: 'kg',
      price: '380',
      ...o,
    }),
  );

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  admin = { id: u.id, email: u.email, userType: 'admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  categoryId = (
    await prisma.category.create({
      data: { name: TAG, slug: TAG.toLowerCase().replaceAll(' ', '-'), sortOrder: 999 },
      select: { id: true },
    })
  ).id;
  storeId = (await listSellingBranches(admin))[0].id;
  savedWeights = await prisma.setting.findFirst({ where: { key: 'weight_choices', branchId: null }, select: { value: true } });
});

afterAll(async () => {
  const locations = (await prisma.branch.findMany({ where: { name: { startsWith: TAG }, type: 'storage' }, select: { id: true } })).map(
    (b) => b.id,
  );
  const ids = (await prisma.product.findMany({ where: { name: { startsWith: TAG } }, select: { id: true } })).map((p) => p.id);
  const bps = (
    await prisma.branchProduct.findMany({
      where: { OR: [{ productId: { in: ids } }, { branchId: { in: locations } }] },
      select: { id: true },
    })
  ).map((b) => b.id);
  const inBps = { branchProductId: { in: bps } };
  const receivings = (await prisma.receivingLine.findMany({ where: inBps, select: { receivingId: true } })).map((r) => r.receivingId);
  await prisma.inventoryMovement.deleteMany({ where: inBps });
  await prisma.inventoryBatch.deleteMany({ where: inBps });
  await prisma.receivingLine.deleteMany({ where: inBps });
  await prisma.receiving.deleteMany({ where: { id: { in: receivings } } });
  const transfers = (
    await prisma.stockTransfer.findMany({
      where: { OR: [{ fromBranchId: { in: locations } }, { toBranchId: { in: locations } }] },
      select: { id: true },
    })
  ).map((t) => t.id);
  await prisma.stockTransferLine.deleteMany({ where: { transferId: { in: transfers } } });
  await prisma.stockTransfer.deleteMany({ where: { id: { in: transfers } } });
  await prisma.auditLog.deleteMany({ where: { entityId: { in: [...bps, ...ids] } } });
  await prisma.branchProduct.deleteMany({ where: { id: { in: bps } } });
  await prisma.productCategory.deleteMany({ where: { productId: { in: ids } } });
  await prisma.product.deleteMany({ where: { id: { in: ids } } });
  await prisma.branch.deleteMany({ where: { id: { in: locations } } });
  await prisma.category.delete({ where: { id: categoryId } });
  if (savedWeights)
    await prisma.setting.updateMany({ where: { key: 'weight_choices', branchId: null }, data: { value: savedWeights.value as number[] } });
  else await prisma.setting.deleteMany({ where: { key: 'weight_choices', branchId: null } });
  await prisma.$disconnect();
});

describe('a storage location', () => {
  it('is added with only a name, past the branch limit, and takes every product', async () => {
    const [a, b] = await Promise.all([createLocation(admin, { name: `${TAG} A` }), createLocation(admin, { name: `${TAG} B` })]);
    locationId = a.id;
    const rows = await prisma.branch.findMany({ where: { id: { in: [a.id, b.id] } }, select: { code: true, type: true } });
    expect(new Set(rows.map((r) => r.code)).size).toBe(2);
    expect(rows.every((r) => r.type === 'storage' && /^LOC-\d+$/.test(r.code))).toBe(true);
    expect(await prisma.branchProduct.count({ where: { branchId: a.id } })).toBe(await prisma.product.count());
  });

  it('is in Inventory but never in prices, products or the shop', async () => {
    const p = await add(1);
    expect((await listInventoryBranches(admin)).some((b) => b.id === locationId)).toBe(true);
    expect((await listPriceGrid(admin)).branches.some((b) => b.id === locationId)).toBe(false);
    expect((await listSellingBranches(admin)).some((b) => b.id === locationId)).toBe(false);
    expect((await listOfferedBranches()).some((b) => b.id === locationId)).toBe(false);
    expect((await getProduct(admin, p.id, true))!.branches.some((b) => b.branchId === locationId)).toBe(false);
    await expect(setOnline(admin, p.id, locationId, true)).rejects.toMatchObject({ status: 404 });
    await expect(
      setPrices(admin, { productId: p.id, prices: [{ branchId: locationId, oldCents: 0, newCents: 38000 }] }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(updateBranch(admin, locationId, { deliveryEnabled: true })).rejects.toMatchObject({ status: 404 });
  });

  it('receives stock, sends it to a branch, and closes only when empty', async () => {
    const p = await add(2);
    const at = async (branchId: string) => (await listStockLevels(admin, branchId)).find((r) => r.productId === p.id)!;
    const bp = await at(locationId);
    await receiveStock(admin, {
      branchId: locationId,
      supplierId: await testSupplierId(),
      receiptNo: 'DEL-LOC',
      receivedAt: new Date().toISOString(),
      lines: [
        {
          branchProductId: bp.branchProductId,
          quantity: '5',
          unitCost: '250',
          expiryDate: new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10),
        },
      ],
    });
    await expect(updateLocation(admin, locationId, { status: 'closed' })).rejects.toMatchObject({
      code: 'IN_USE',
      message: expect.stringContaining('still has stock'),
    });

    await createTransfer(admin, {
      mode: 'send',
      fromBranchId: locationId,
      toBranchId: storeId,
      lines: [{ productId: p.id, quantity: '5' }],
    });
    await expect(updateLocation(admin, locationId, { status: 'closed' })).rejects.toMatchObject({
      code: 'IN_USE',
      message: expect.stringContaining('not finished'),
    });
    const t = (await listTransfers(admin, locationId)).transfers[0];
    await actOnTransfer(admin, t.id, 'receive');
    expect((await at(locationId)).onHand).toBe(0);
    expect((await at(storeId)).onHand).toBe(5000);
    expect((await listProducts(admin)).find((x) => x.id === p.id)!.branches.find((b) => b.branchId === storeId)!.onHand).toBe(5000);

    await updateLocation(admin, locationId, { status: 'closed' });
    expect((await listInventoryBranches(admin)).some((b) => b.id === locationId)).toBe(false);
    // Products added while it was closed are there again once it reopens.
    const later = await add(3);
    await updateLocation(admin, locationId, { status: 'active' });
    expect(await prisma.branchProduct.count({ where: { branchId: locationId, productId: later.id } })).toBe(1);
  });
});

describe('product prices, weights and records', () => {
  it('saves everything from the form, then moves a branch with the base price', async () => {
    const p = await add(4, {
      costPrice: '300',
      weightChoicesG: [1000, 500],
      minWeightG: 500,
      estWeightG: 1200,
      posTaxCode: 'VE',
      branches: [{ branchId: storeId, price: '', online: true, restockLevel: '2.5' }],
    });
    const row = (await getProduct(admin, p.id, true))!;
    expect(row).toMatchObject({
      basePriceCents: 38000,
      costPriceCents: 30000,
      weightChoicesG: [500, 1000],
      minWeightG: 500,
      estWeightG: 1200,
      posTaxCode: 'VE',
    });
    expect(row.branches.find((b) => b.branchId === storeId)).toMatchObject({ priceCents: 38000, isAvailable: true, reorderPoint: 2500 });
    expect([row.createdByName, row.updatedByName].every(Boolean)).toBe(true);
    expect(Date.parse(row.createdAt)).toBeGreaterThan(Date.now() - 300_000);
    expect((await getProduct(admin, p.id, false))!.costPriceCents).toBeNull();
    expect((await listProducts(admin)).find((x) => x.id === p.id)).not.toHaveProperty('costPriceCents');

    await updateProduct(
      admin,
      p.id,
      updateProductSchema.parse({ basePrice: '400', branches: [{ branchId: storeId, oldCents: 38000, price: '400', restockLevel: '' }] }),
    );
    const after = (await getProduct(admin, p.id, true))!;
    expect(after.basePriceCents).toBe(40000);
    expect(after.branches.find((b) => b.branchId === storeId)).toMatchObject({ priceCents: 40000, reorderPoint: 0 });
    const bp = await prisma.branchProduct.findFirstOrThrow({ where: { productId: p.id, branchId: storeId }, select: { id: true } });
    expect(await prisma.auditLog.count({ where: { entityId: bp.id, action: 'price_change' } })).toBe(2);
    // An old form can't overwrite a newer price, and nothing else of that save is kept.
    await expect(
      updateProduct(
        admin,
        p.id,
        updateProductSchema.parse({ name: 'Other', branches: [{ branchId: storeId, oldCents: 38000, price: '390' }] }),
      ),
    ).rejects.toMatchObject({ code: 'PRICE_CHANGED' });
    expect((await getProduct(admin, p.id, true))!.name).toBe(`${TAG} 4`);
  });

  it('shows and hides many at one branch, naming the ones that cannot be sold', async () => {
    const [a, b] = [await add(5), await add(6)];
    await updateProduct(admin, b.id, updateProductSchema.parse({ isActive: false }));
    const online = async () =>
      (await listProducts(admin))
        .filter((x) => [a.id, b.id].includes(x.id))
        .map((x) => x.branches.map((at) => at.branchId === storeId && at.isAvailable));
    expect(await setOnlineMany(admin, storeId, [a.id, b.id], true)).toEqual({
      changed: 1,
      skipped: [{ name: `${TAG} 6`, reason: 'This product is inactive' }],
    });
    expect((await online()).map((x) => x.filter(Boolean).length)).toEqual([1, 0]); // only this branch, only the active one
    expect(await setOnlineMany(admin, storeId, [a.id, b.id], false)).toEqual({ changed: 1, skipped: [] });
    expect((await online()).flat().some(Boolean)).toBe(false);
  });

  it('keeps one weight list, even when two people save it first at once', async () => {
    await Promise.all([saveWeightChoices(admin, [300, 600]), saveWeightChoices(admin, [300, 600])]);
    expect(await listWeightChoices()).toEqual([300, 600]);
    expect(await prisma.setting.count({ where: { key: 'weight_choices' } })).toBe(1);
  });
});
