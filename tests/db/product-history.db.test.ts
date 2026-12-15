// The history tabs of one product against a real Postgres (the Neon "test" branch). Fixtures are tagged with STAMP and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { receiveStock } from '../../services/inventory/receiving';
import { adjustStock } from '../../services/inventory/levels';
import { setPrices } from '../../services/pricing';
import { getProduct } from '../../services/products';
import { getStockHistory, listProductPrices } from '../../services/product-history';

const STAMP = Date.now().toString();
const TAG = `ZZ hist ${STAMP}`;
const CODE = `PH${STAMP.slice(-6)}`;
let admin: SessionUser;
let staffB: SessionUser;
let A: string;
let B: string;
let belly: string;
let bellyA: string;
let bellyB: string;
let otherA: string;
let s1: string;
let s2: string;

const addDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const receive = (branchId: string, branchProductId: string, supplierId: string, day: number, quantity: string, unitCost: string) =>
  receiveStock(admin, {
    branchId, supplierId, receiptNo: `DR-${day}`, receivedAt: `2026-12-0${day}T02:00:00.000Z`,
    lines: [{ branchProductId, quantity, unitCost, expiryDate: addDays(20) }],
  });

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  admin = { id: u.id, email: u.email, userType: 'admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  const branch = async (key: string) =>
    (await prisma.branch.create({ data: { code: `${CODE}${key}`, name: `${TAG} ${key}`, phone: '09170000000', status: 'paused', deliveryEnabled: false, pickupEnabled: false }, select: { id: true } })).id;
  A = await branch('A');
  B = await branch('B');
  staffB = { ...admin, userType: 'branch_staff', branchId: B, roleScope: 'own_branch' };
  const product = (sku: string, branches: string[]) =>
    prisma.product.create({
      data: {
        sku, name: `${TAG} ${sku}`, posName: `${TAG} ${sku}`, unit: 'kg', soldByWeight: true, storage: 'fresh', specialDiscountEligible: false, isActive: true,
        branchProducts: { create: branches.map((branchId) => ({ branchId, priceCents: 30000, isAvailable: false, reorderPoint: 0 })) },
      },
      select: { id: true, branchProducts: { select: { id: true, branchId: true } } },
    });
  const p = await product(`${CODE}1`, [A, B]);
  belly = p.id;
  bellyA = p.branchProducts.find((b) => b.branchId === A)!.id;
  bellyB = p.branchProducts.find((b) => b.branchId === B)!.id;
  otherA = (await product(`${CODE}2`, [A])).branchProducts[0].id;
  const supplier = async (name: string) => (await prisma.supplier.create({ data: { name: `${TAG} ${name}`, status: 'active' }, select: { id: true } })).id;
  s1 = await supplier('S1');
  s2 = await supplier('S2');

  // Saved out of order on purpose: history follows the delivery date, not the order of typing.
  await receive(A, bellyA, s2, 3, '5', '250');
  await receive(A, bellyA, s1, 1, '10', '240');
  await receive(A, bellyA, s1, 2, '10', '240');
  await receive(B, bellyB, s1, 4, '2', '260');
  await receive(A, otherA, s2, 5, '9', '999');
  await adjustStock(admin, { branchProductId: bellyA, direction: 'remove', quantity: '1', reasonType: 'wastage', note: 'Spoiled' });
  await setPrices(admin, { productId: belly, prices: [{ branchId: A, oldCents: 30000, newCents: 33000 }] });
});

afterAll(async () => {
  const bps = [bellyA, bellyB, otherA];
  await prisma.auditLog.deleteMany({ where: { entityId: { in: bps } } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: { in: bps } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: { in: bps } } });
  await prisma.receivingLine.deleteMany({ where: { branchProductId: { in: bps } } });
  await prisma.receiving.deleteMany({ where: { branchId: { in: [A, B] } } });
  await prisma.branchProduct.deleteMany({ where: { branchId: { in: [A, B] } } });
  await prisma.product.deleteMany({ where: { sku: { startsWith: CODE } } });
  await prisma.supplier.deleteMany({ where: { id: { in: [s1, s2] } } });
  await prisma.branch.deleteMany({ where: { id: { in: [A, B] } } });
  await prisma.$disconnect();
});

describe('product history', () => {
  it('shows stock, costs and suppliers of this product only, by delivery date', async () => {
    const h = await getStockHistory(admin, belly);
    expect(h.onHand).toBe(26000);
    expect(h.movements).toHaveLength(5);
    expect(h.movements[0]).toMatchObject({ type: 'wastage', quantity: -1000, reason: 'Spoiled', branchName: `${TAG} A` });
    expect(h.costs.map((c) => [c.branchName, c.oldCents, c.newCents])).toEqual([
      [`${TAG} B`, null, 26000],
      [`${TAG} A`, 24000, 25000],
      [`${TAG} A`, null, 24000],
    ]);
    expect(h.suppliers).toMatchObject([
      { supplierName: `${TAG} S1`, deliveries: 3, quantity: 22000, lastCostCents: 26000 },
      { supplierName: `${TAG} S2`, deliveries: 1, quantity: 5000, lastCostCents: 25000 },
    ]);
    expect(h.lastDelivery).toMatchObject({ unitCostCents: 26000, supplierName: `${TAG} S1` });
  });

  it('branch staff see only their own branch', async () => {
    const h = await getStockHistory(staffB, belly);
    expect(h.onHand).toBe(2000);
    expect(h.movements).toHaveLength(1);
    expect(h.costs).toHaveLength(1);
    expect(h.suppliers).toMatchObject([{ deliveries: 1, quantity: 2000 }]);
    expect(await listProductPrices(staffB, belly)).toEqual([]);
    expect((await getProduct(staffB, belly, true))!.branches.map((b) => b.branchId)).toEqual([B]);
  });

  it('shows price changes', async () => {
    expect(await listProductPrices(admin, belly)).toMatchObject([{ oldCents: 30000, newCents: 33000, branchName: `${TAG} A` }]);
  });

  it('a product that does not exist is null', async () => {
    expect(await getProduct(admin, '00000000-0000-4000-8000-000000000000', true)).toBeNull();
  });
});
