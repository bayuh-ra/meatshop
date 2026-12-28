// Concurrency + weighted-stock coverage for the order lifecycle against a real
// Postgres (Neon "test" branch). Guards against the transition TOCTOU: two staff
// acting on one order must not double-restore stock. Also exercises the weighted
// grams round-trip (decrement on place, restore on cancel) that the unit-price
// tests don't cover.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { cancelOrder, placeOrder } from '../../services/orders';
import type { PlaceOrderInput } from '../../schema/orders';

const STAMP = Date.now().toString();
const TAG = `ZZ orders-conc ${STAMP}`;
const CODE = `OX${STAMP.slice(-6)}`;

let branchId: string;
let catId: string;
let pFlat: string;
let bpFlat: string;
let pWeighed: string;
let bpWeighed: string;
let customer: SessionUser;
let staff: SessionUser;
const createdOrderIds: string[] = [];

const session = (id: string, userType: SessionUser['userType']): SessionUser => ({ id, email: '', userType, status: 'active', roleId: null, branchId: null, roleScope: null });
const place = (over: Partial<PlaceOrderInput>): PlaceOrderInput => ({
  idempotencyKey: crypto.randomUUID(), branchId, fulfillment: 'pickup', paymentMethod: 'pay_at_pickup',
  slot: 'Today 2:00-3:00 PM', lines: [], ...over,
});
const qtyOf = async (branchProductId: string) =>
  (await prisma.inventoryBatch.findMany({ where: { branchProductId }, select: { quantity: true } })).reduce((s, r) => s + r.quantity, 0);
async function track<T extends { id: string }>(o: T): Promise<T> { createdOrderIds.push(o.id); return o; }

beforeAll(async () => {
  const cust = await prisma.customer.findFirstOrThrow({ select: { userId: true } });
  customer = session(cust.userId, 'customer');
  const admin = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true } });
  staff = session(admin.id, 'admin');

  const b = await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true, settings: { create: { key: 'minOrder', value: 0 } } }, select: { id: true } });
  branchId = b.id;
  const c = await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-ox-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } });
  catId = c.id;

  const flat = await prisma.product.create({
    data: {
      sku: `${CODE}F`, name: `${TAG} flat`, posName: `${TAG} flat`, unit: 'piece', soldByWeight: false, storage: 'fresh',
      specialDiscountEligible: false, isActive: true,
      productCategories: { create: { categoryId: catId } },
      branchProducts: { create: [{ branchId, priceCents: 10000, isAvailable: true, reorderPoint: 0 }] },
    },
    select: { id: true, branchProducts: { select: { id: true } } },
  });
  pFlat = flat.id; bpFlat = flat.branchProducts[0].id;

  const weighed = await prisma.product.create({
    data: {
      sku: `${CODE}W`, name: `${TAG} weighed`, posName: `${TAG} weighed`, unit: 'kg', soldByWeight: true, weightChoicesG: [1500], storage: 'fresh',
      specialDiscountEligible: false, isActive: true,
      productCategories: { create: { categoryId: catId } },
      branchProducts: { create: [{ branchId, priceCents: 50000, isAvailable: true, reorderPoint: 0 }] },
    },
    select: { id: true, branchProducts: { select: { id: true } } },
  });
  pWeighed = weighed.id; bpWeighed = weighed.branchProducts[0].id;

  await prisma.inventoryBatch.create({ data: { branchProductId: bpFlat, initialQuantity: 100, quantity: 100, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });
  await prisma.inventoryBatch.create({ data: { branchProductId: bpWeighed, initialQuantity: 100000, quantity: 100000, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!branchId || !bpFlat || !bpWeighed || !pFlat || !pWeighed || !catId) return;
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: { in: createdOrderIds } } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: { in: [bpFlat, bpWeighed] } } });
  await prisma.orderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.orderEvent.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: { in: [bpFlat, bpWeighed] } } });
  await prisma.branchProduct.deleteMany({ where: { productId: { in: [pFlat, pWeighed] } } });
  await prisma.productCategory.deleteMany({ where: { productId: { in: [pFlat, pWeighed] } } });
  await prisma.product.deleteMany({ where: { id: { in: [pFlat, pWeighed] } } });
  await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.setting.deleteMany({ where: { branchId: branchId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
});

describe('transition concurrency', () => {
  it('does not restore stock twice when two cancels race on one order', async () => {
    const before = await qtyOf(bpFlat);
    const order = await track(await placeOrder(customer, place({ lines: [{ productId: pFlat, qty: 5 }] })));
    expect(await qtyOf(bpFlat)).toBe(before - 5);

    const results = await Promise.allSettled([cancelOrder(staff, order.id), cancelOrder(staff, order.id)]);
    const ok = results.filter((r) => r.status === 'fulfilled').length;
    const failed = results.filter((r) => r.status === 'rejected').length;

    expect(ok).toBe(1);
    expect(failed).toBe(1);
    expect(await qtyOf(bpFlat)).toBe(before); // restored exactly once
  });
});

describe('weighted stock round-trip', () => {
  it('decrements grams on place and restores them on cancel', async () => {
    const before = await qtyOf(bpWeighed);
    const order = await track(await placeOrder(customer, place({ lines: [{ productId: pWeighed, qty: 1, weightKg: 1.5 }] })));
    expect(await qtyOf(bpWeighed)).toBe(before - 1500); // 1.5 kg -> 1500 g

    await cancelOrder(staff, order.id);
    expect(await qtyOf(bpWeighed)).toBe(before);
  });
});
