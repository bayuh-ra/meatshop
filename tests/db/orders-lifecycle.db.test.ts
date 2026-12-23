// Full thin-spine lifecycle against a real Postgres (Neon "test" branch):
// a customer places an order, then staff move it placed -> confirmed ->
// out_for_delivery -> delivered, with an OrderEvent recorded at each step.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { confirmOrder, getOrder, markDelivered, markOutForDelivery, placeOrder } from '../../services/orders';
import type { PlaceOrderInput } from '../../schema/orders';

const STAMP = Date.now().toString();
const TAG = `ZZ orders-life ${STAMP}`;
const CODE = `OL${STAMP.slice(-6)}`;

let branchId: string;
let catId: string;
let productId: string;
let branchProductId: string;
let customer: SessionUser;
let staff: SessionUser;
const createdOrderIds: string[] = [];

const session = (id: string, userType: SessionUser['userType']): SessionUser => ({ id, email: '', userType, status: 'active', roleId: null, branchId: null, roleScope: null });

const input = (): PlaceOrderInput => ({
  idempotencyKey: crypto.randomUUID(), branchId, fulfillment: 'delivery', paymentMethod: 'cod',
  slot: 'Today 2:00-3:00 PM', lines: [{ productId, qty: 2 }],
});

beforeAll(async () => {
  const cust = await prisma.customer.findFirstOrThrow({ select: { userId: true } });
  customer = session(cust.userId, 'customer');
  const admin = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true } });
  staff = session(admin.id, 'admin');

  const b = await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'paused', deliveryEnabled: true, pickupEnabled: true }, select: { id: true } });
  branchId = b.id;
  const c = await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-ol-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } });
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
  await prisma.deliveryZone.create({ data: { branchId, name: `${TAG} zone`, fromKm: 0, radiusKm: 5, feeModel: 'flat', flatFeeCents: 9000, minOrderCents: 0, etaMins: 45, isActive: true } });
  await prisma.inventoryBatch.create({ data: { branchProductId, initialQuantity: 100, quantity: 100, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });
});

afterAll(async () => {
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
  await prisma.deliveryZone.deleteMany({ where: { branchId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
});

describe('order lifecycle', () => {
  it('runs placed -> confirmed -> out_for_delivery -> delivered with an event each step', async () => {
    const placed = await placeOrder(customer, input());
    createdOrderIds.push(placed.id);
    expect(placed.status).toBe('placed');

    expect((await confirmOrder(staff, placed.id)).status).toBe('confirmed');
    expect((await markOutForDelivery(staff, placed.id)).status).toBe('out_for_delivery');
    const delivered = await markDelivered(staff, placed.id);
    expect(delivered.status).toBe('delivered');
    expect(delivered.completedAt).not.toBeNull();

    const full = await getOrder(staff, placed.id);
    const trail = full.orderEvents.filter((e) => e.type === 'status_change').map((e) => e.toStatus);
    expect(trail).toEqual(['placed', 'confirmed', 'out_for_delivery', 'delivered']);
  });
});
