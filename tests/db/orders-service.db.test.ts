// Order service against a real Postgres (Neon "test" branch): placement guard,
// status transitions with events + audit, cancel-restores-stock, customer scoping.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import { cancelOrder, confirmOrder, getMyOrder, markDelivered, placeOrder } from '../../services/orders';
import type { PlaceOrderInput } from '../../schema/orders';

const STAMP = Date.now().toString();
const TAG = `ZZ orders-svc ${STAMP}`;
const CODE = `OS${STAMP.slice(-6)}`;

let branchId: string;
let catId: string;
let productId: string;
let branchProductId: string;
let custA: SessionUser;
let custB: SessionUser;
let staff: SessionUser;
const createdOrderIds: string[] = [];

const place = (over: Partial<PlaceOrderInput> = {}): PlaceOrderInput => ({
  idempotencyKey: crypto.randomUUID(),
  branchId,
  fulfillment: 'pickup',
  paymentMethod: 'pay_at_pickup',
  slot: 'Today 2:00-3:00 PM',
  lines: [{ productId, qty: 5 }],
  ...over,
});

const session = (userId: string, userType: SessionUser['userType']): SessionUser => ({
  id: userId, email: '', userType, status: 'active', roleId: null, branchId: null, roleScope: null,
});

async function batchQty(): Promise<number> {
  const rows = await prisma.inventoryBatch.findMany({ where: { branchProductId }, select: { quantity: true } });
  return rows.reduce((s, r) => s + r.quantity, 0);
}
async function track<T extends { id: string }>(o: T): Promise<T> { createdOrderIds.push(o.id); return o; }

beforeAll(async () => {
  const customers = await prisma.customer.findMany({ take: 2, select: { id: true, userId: true } });
  if (customers.length < 2) throw new Error('Test DB needs at least 2 customers');
  custA = session(customers[0].userId, 'customer');
  custB = session(customers[1].userId, 'customer');
  const admin = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true } });
  staff = session(admin.id, 'admin');

  const b = await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true, settings: { create: { key: 'minOrder', value: 0 } } }, select: { id: true } });
  branchId = b.id;
  const c = await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-os-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } });
  catId = c.id;
  const p = await prisma.product.create({
    data: {
      sku: `${CODE}P`, name: `${TAG} prod`, posName: `${TAG} prod`, unit: 'piece', soldByWeight: false, storage: 'fresh',
      specialDiscountEligible: false, isActive: true,
      productCategories: { create: { categoryId: catId } },
      branchProducts: { create: [{ branchId, priceCents: 10000, isAvailable: true, reorderPoint: 0 }] },
    },
    select: { id: true, branchProducts: { select: { id: true } } },
  });
  productId = p.id;
  branchProductId = p.branchProducts[0].id;
  await prisma.inventoryBatch.create({ data: { branchProductId, initialQuantity: 100, quantity: 100, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!branchId || !branchProductId || !productId || !catId) return;
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: { in: createdOrderIds } } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId } });
  await prisma.orderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.orderEvent.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId } });
  await prisma.branchProduct.deleteMany({ where: { productId } });
  await prisma.productCategory.deleteMany({ where: { productId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.setting.deleteMany({ where: { branchId: branchId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
});

describe('placeOrder', () => {
  it('persists an order for a customer session', async () => {
    const order = await track(await placeOrder(custA, place()));
    expect(order.status).toBe('placed');
    expect(order.customerId).toBeTruthy();
  });

  it('refuses a non-customer actor', async () => {
    const err = (await placeOrder(staff, place()).then(() => null, (e) => e)) as HttpError;
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(403);
  });
});

describe('transitions', () => {
  it('confirms a placed order, setting confirmedAt + event + audit', async () => {
    const order = await track(await placeOrder(custA, place()));
    const confirmed = await confirmOrder(staff, order.id);
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.confirmedAt).not.toBeNull();
    expect(confirmed.orderEvents.some((e) => e.toStatus === 'confirmed')).toBe(true);
    const audits = await prisma.auditLog.count({ where: { entity: 'order', entityId: order.id } });
    expect(audits).toBeGreaterThanOrEqual(1);
  });

  it('rejects an illegal jump (placed -> delivered) and changes nothing', async () => {
    const order = await track(await placeOrder(custA, place()));
    const err = (await markDelivered(staff, order.id).then(() => null, (e) => e)) as HttpError;
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(400);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true } });
    expect(after.status).toBe('placed');
  });

  it('restores stock when an order is cancelled', async () => {
    const before = await batchQty();
    const order = await track(await placeOrder(custA, place({ lines: [{ productId, qty: 5 }] })));
    expect(await batchQty()).toBe(before - 5);
    await cancelOrder(staff, order.id, 'customer changed mind');
    expect(await batchQty()).toBe(before);
  });
});

describe('customer scoping', () => {
  it('refuses reading another customer\'s order', async () => {
    const order = await track(await placeOrder(custA, place()));
    const err = (await getMyOrder(custB, order.id).then(() => null, (e) => e)) as HttpError;
    expect(err).toBeInstanceOf(HttpError);
    expect([403, 404]).toContain(err.status);
  });
});
