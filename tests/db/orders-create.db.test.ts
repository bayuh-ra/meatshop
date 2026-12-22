// Order creation against a real Postgres (Neon "test" branch): persistence,
// idempotency, and batch stock decrement. Seed data is tagged and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import { priceOrder } from '../../lib/orders/pricing';
import { createOrderRow, findOrderById } from '../../prisma/helper/order';
import type { PlaceOrderInput } from '../../schema/orders';

const STAMP = Date.now().toString();
const TAG = `ZZ orders-create ${STAMP}`;
const CODE = `OC${STAMP.slice(-6)}`;

let branchId: string;
let catId: string;
let productId: string;
let branchProductId: string;
let customerId: string;
let userId: string;
const createdOrderIds: string[] = [];

const place = (over: Partial<PlaceOrderInput>): PlaceOrderInput => ({
  idempotencyKey: crypto.randomUUID(),
  branchId,
  fulfillment: 'pickup',
  paymentMethod: 'pay_at_pickup',
  slot: 'Today 2:00-3:00 PM',
  lines: [{ productId, qty: 3 }],
  ...over,
});

async function batchQty(): Promise<number> {
  const rows = await prisma.inventoryBatch.findMany({ where: { branchProductId }, select: { quantity: true } });
  return rows.reduce((s, r) => s + r.quantity, 0);
}

beforeAll(async () => {
  const cust = await prisma.customer.findFirstOrThrow({ select: { id: true, userId: true } });
  customerId = cust.id;
  userId = cust.userId;

  const b = await prisma.branch.create({
    data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'paused', deliveryEnabled: true, pickupEnabled: true },
    select: { id: true },
  });
  branchId = b.id;
  const c = await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-oc-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } });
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
  // 100 in stock, expiring well in the future.
  await prisma.inventoryBatch.create({
    data: { branchProductId, initialQuantity: 100, quantity: 100, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() },
  });
});

afterAll(async () => {
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId } });
  await prisma.orderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.orderEvent.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId } });
  await prisma.branchProduct.deleteMany({ where: { productId } });
  await prisma.productCategory.deleteMany({ where: { productId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
});

describe('createOrderRow', () => {
  it('persists the order + items, decrements stock, writes a placed event', async () => {
    const input = place({});
    const priced = await priceOrder(prisma, input);
    const order = await createOrderRow(input, priced, { customerId, userId });
    createdOrderIds.push(order.id);

    expect(order.status).toBe('placed');
    expect(order.paymentStatus).toBe('unpaid');
    expect(order.totalCents).toBe(30000);
    expect(order.pickupPin).toMatch(/^\d{6}$/);
    expect(order.orderItems.length).toBe(1);
    expect(order.orderItems[0].quantity).toBe(3);
    expect(order.orderEvents.some((e) => e.type === 'status_change' && e.toStatus === 'placed')).toBe(true);

    expect(await batchQty()).toBe(97);
    const moves = await prisma.inventoryMovement.findMany({ where: { branchProductId, type: 'sale' }, select: { quantity: true } });
    expect(moves.reduce((s, m) => s + m.quantity, 0)).toBe(-3);
  });

  it('is idempotent on idempotencyKey (no second order, no double decrement)', async () => {
    const input = place({});
    const priced = await priceOrder(prisma, input);
    const first = await createOrderRow(input, priced, { customerId, userId });
    createdOrderIds.push(first.id);
    const qtyAfterFirst = await batchQty();

    const again = await createOrderRow(input, priced, { customerId, userId });
    expect(again.id).toBe(first.id);
    expect(await batchQty()).toBe(qtyAfterFirst);
  });

  it('rejects an order beyond available stock and changes nothing', async () => {
    const before = await batchQty();
    const input = place({ lines: [{ productId, qty: 100000 }] });
    const priced = await priceOrder(prisma, input);
    const err = await createOrderRow(input, priced, { customerId, userId }).then(() => null, (e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(await batchQty()).toBe(before);
    const found = await prisma.order.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    expect(found).toBeNull();
  });
});
