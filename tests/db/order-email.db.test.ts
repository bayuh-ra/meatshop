// sendOrderEmail against a real Postgres (Neon "test" branch): sends the order
// email (console in dev, RESEND unset) and writes an EmailLog row. Guard for a
// missing recipient email is defensive only — User.email is NOT NULL + unique,
// so a null address can't be constructed here (see ledger ruling).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { placeOrder } from '../../services/orders';
import { sendOrderEmail } from '../../lib/email/order';

const STAMP = Date.now().toString();
const TAG = `ZZ order-email ${STAMP}`;
const CODE = `OE${STAMP.slice(-6)}`;

let branchId: string;
let catId: string;
let productId: string;
let bpId: string;
let customer: SessionUser;
let orderId: string;

beforeAll(async () => {
  const cust = await prisma.customer.findFirstOrThrow({ select: { userId: true } });
  customer = { id: cust.userId, email: '', userType: 'customer', status: 'active', roleId: null, branchId: null, roleScope: null };

  const b = await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true, settings: { create: { key: 'minOrder', value: 0 } } }, select: { id: true } });
  branchId = b.id;
  const c = await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-oe-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } });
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
  // Placing sends its own email; this suite counts only the ones it sends itself.
  await prisma.emailLog.deleteMany({ where: { orderId } });
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!branchId || !bpId || !productId || !catId || !orderId) return;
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
  await prisma.setting.deleteMany({ where: { branchId: branchId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
});

describe('sendOrderEmail', () => {
  it('sends and logs one EmailLog row per event, and never throws', async () => {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { orderItems: true, orderEvents: true, customer: { select: { firstName: true, lastName: true, mobile: true } }, branch: { select: { name: true } } } });

    await expect(sendOrderEmail(order as never, 'confirmed')).resolves.toBeUndefined();
    const rows = await prisma.emailLog.findMany({ where: { orderId } });
    expect(rows).toHaveLength(1);
    expect(rows[0].template).toBe('order_confirmation');
    expect(['sent', 'queued']).toContain(rows[0].status);

    await sendOrderEmail(order as never, 'out_for_delivery');
    expect(await prisma.emailLog.count({ where: { orderId } })).toBe(2);
  });
});
