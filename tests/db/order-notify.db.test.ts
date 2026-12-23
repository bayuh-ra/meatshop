// Dispatcher wired into the order seam, against a real Postgres (Neon "test").
// Confirming / marking-out-for-delivery writes a bell Notification per event,
// and a failing email channel is isolated — the transition still succeeds and
// the bell row is still written. (sendEmail is mocked to throw here.)
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/email/send', () => ({ sendEmail: vi.fn().mockRejectedValue(new Error('email down')) }));

import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { confirmOrder, markOutForDelivery, placeOrder } from '../../services/orders';

const STAMP = Date.now().toString();
const TAG = `ZZ order-notify ${STAMP}`;
const CODE = `ON${STAMP.slice(-6)}`;

let branchId: string;
let catId: string;
let productId: string;
let bpId: string;
let custUserId: string;
let customer: SessionUser;
let staff: SessionUser;
let orderId: string;

beforeAll(async () => {
  const cust = await prisma.customer.findFirstOrThrow({ select: { userId: true } });
  custUserId = cust.userId;
  customer = { id: custUserId, email: '', userType: 'customer', status: 'active', roleId: null, branchId: null, roleScope: null };
  const admin = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true } });
  staff = { id: admin.id, email: '', userType: 'admin', status: 'active', roleId: null, branchId: null, roleScope: null };

  const b = await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'paused', deliveryEnabled: true, pickupEnabled: true }, select: { id: true } });
  branchId = b.id;
  const c = await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-on-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } });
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
  productId = p.id; bpId = p.branchProducts[0].id;
  await prisma.inventoryBatch.create({ data: { branchProductId: bpId, initialQuantity: 100, quantity: 100, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });

  const order = await placeOrder(customer, { idempotencyKey: crypto.randomUUID(), branchId, fulfillment: 'pickup', paymentMethod: 'pay_at_pickup', slot: 'Today 2:00-3:00 PM', lines: [{ productId, qty: 1 }] });
  orderId = order.id;
});

afterAll(async () => {
  await prisma.notification.deleteMany({ where: { orderId } });
  await prisma.emailLog.deleteMany({ where: { orderId } });
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: orderId } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: bpId } });
  await prisma.orderItem.deleteMany({ where: { orderId } });
  await prisma.orderEvent.deleteMany({ where: { orderId } });
  await prisma.order.deleteMany({ where: { id: orderId } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: bpId } });
  await prisma.branchProduct.deleteMany({ where: { productId } });
  await prisma.productCategory.deleteMany({ where: { productId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
});

describe('order notification dispatch', () => {
  it('writes a bell notification per event and survives an email failure', async () => {
    const confirmed = await confirmOrder(staff, orderId);
    expect(confirmed.status).toBe('confirmed');
    const afterConfirm = await prisma.notification.findMany({ where: { orderId } });
    expect(afterConfirm).toHaveLength(1);
    expect(afterConfirm[0].userId).toBe(custUserId);
    expect(afterConfirm[0].readAt).toBeNull();

    const oofd = await markOutForDelivery(staff, orderId);
    expect(oofd.status).toBe('out_for_delivery');
    expect(await prisma.notification.count({ where: { orderId } })).toBe(2);

    // The email channel threw but was isolated: transitions succeeded, bell rows written,
    // and the failure was recorded (not raised).
    const emails = await prisma.emailLog.findMany({ where: { orderId } });
    expect(emails.length).toBeGreaterThanOrEqual(1);
    expect(emails.every((e) => e.status === 'failed')).toBe(true);
  });
});
