// Dispatcher wired into the order seam, against a real Postgres (Neon "test").
// Confirming / marking-out-for-delivery writes a bell Notification per event,
// and a failing email channel is isolated — the transition still succeeds and
// the bell row is still written. (sendEmail is mocked to throw here.)
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/email/send', () => ({ sendEmail: vi.fn().mockRejectedValue(new Error('email down')) }));

import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { assignRider, confirmOrder, markOutForDelivery, markReady, placeOrder } from '../../services/orders';

const STAMP = Date.now().toString();
const TAG = `ZZ order-notify ${STAMP}`;
const CODE = `ON${STAMP.slice(-6)}`;

let branchId: string;
let catId: string;
let addressId: string;
let productId: string;
let bpId: string;
let custUserId: string;
let customer: SessionUser;
let staff: SessionUser;
let orderId: string;
let riderUserId: string;
let riderId: string;

beforeAll(async () => {
  const cust = await prisma.customer.findFirstOrThrow({ select: { id: true, userId: true } });
  custUserId = cust.userId;
  customer = { id: custUserId, email: '', userType: 'customer', status: 'active', roleId: null, branchId: null, roleScope: null };
  const { city, ...barangay } = await prisma.psgcBarangay.findFirstOrThrow({
    select: { code: true, name: true, city: { select: { code: true, name: true, region: { select: { code: true, name: true } } } } },
  });
  addressId = (await prisma.address.create({
    data: {
      customerId: cust.id, regionCode: city.region.code, regionName: city.region.name, cityCode: city.code, cityName: city.name,
      barangayCode: barangay.code, barangayName: barangay.name, postalCode: '8002', streetAddress: TAG, latitude: 6.75, longitude: 125.35, isDefault: false,
    },
    select: { id: true },
  })).id;
  const admin = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true } });
  staff = { id: admin.id, email: '', userType: 'admin', status: 'active', roleId: null, branchId: null, roleScope: null };

  const b = await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true, settings: { create: { key: 'minOrder', value: 0 } } }, select: { id: true } });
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

  await prisma.deliveryZone.create({ data: { branchId, name: `${TAG} zone`, fromKm: 0, radiusKm: 5, feeModel: 'flat', flatFeeCents: 9000, minOrderCents: 0, etaMins: 45, isActive: true } });
  const riderUser = await prisma.user.create({
    data: { email: `zz-on-${STAMP}@test.local`, name: 'ZZ Rider', emailVerified: false, userType: 'branch_staff', status: 'active', branchId },
    select: { id: true },
  });
  riderUserId = riderUser.id;
  riderId = (await prisma.rider.create({ data: { userId: riderUserId, vehicle: 'motorcycle', plateNo: 'ZZ-1', status: 'online' }, select: { id: true } })).id;

  const order = await placeOrder(customer, { idempotencyKey: crypto.randomUUID(), branchId, fulfillment: 'delivery', paymentMethod: 'cod', slot: 'Today 2:00-3:00 PM', addressId, lines: [{ productId, qty: 1 }] });
  orderId = order.id;
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!branchId || !bpId || !productId || !catId || !orderId || !riderUserId || !addressId) return;
  await prisma.notification.deleteMany({ where: { orderId } });
  await prisma.emailLog.deleteMany({ where: { orderId } });
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: orderId } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: bpId } });
  await prisma.orderItem.deleteMany({ where: { orderId } });
  await prisma.orderEvent.deleteMany({ where: { orderId } });
  await prisma.order.deleteMany({ where: { id: orderId } });
  await prisma.rider.deleteMany({ where: { userId: riderUserId } });
  await prisma.user.deleteMany({ where: { id: riderUserId } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: bpId } });
  await prisma.deliveryZone.deleteMany({ where: { branchId } });
  await prisma.branchProduct.deleteMany({ where: { productId } });
  await prisma.productCategory.deleteMany({ where: { productId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.setting.deleteMany({ where: { branchId: branchId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
  await prisma.address.deleteMany({ where: { id: addressId } });
});

describe('order notification dispatch', () => {
  it('writes a bell notification per event and survives an email failure', async () => {
    const confirmed = await confirmOrder(staff, orderId);
    expect(confirmed.status).toBe('confirmed');
    const afterConfirm = await prisma.notification.findMany({ where: { orderId } });
    expect(afterConfirm).toHaveLength(1);
    expect(afterConfirm[0].userId).toBe(custUserId);
    expect(afterConfirm[0].readAt).toBeNull();

    // Neither step notifies the customer.
    await markReady(staff, orderId);
    await assignRider(staff, orderId, riderId);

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
