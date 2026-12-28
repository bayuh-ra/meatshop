// Dispatcher wired into the order seam, against a real Postgres (Neon "test").
// Every lifecycle step writes exactly one bell Notification (and tries one email),
// a refused step writes nothing, and a failing email channel is isolated — the transition still succeeds and
// the bell row is still written. (sendEmail is mocked to throw here.)
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/email/send', () => ({ sendEmail: vi.fn().mockRejectedValue(new Error('email down')) }));
// Passes through to the real lookup; one test blinds it once to replay a save that raced past it.
vi.mock('../../prisma/helper/order', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../prisma/helper/order')>();
  return { ...real, findOrderByKey: vi.fn(real.findOrderByKey) };
});

import { render } from '@react-email/components';
import { prisma } from '../../lib/db';
import { sendEmail } from '../../lib/email/send';
import { findOrderByKey } from '../../prisma/helper/order';
import type { SessionUser } from '../../lib/auth/session';
import {
  assignRider, cancelOrder, cancelOwnOrder, collectAtCounter, confirmOrder, markDelivered,
  createStaffOrder, markFailedDelivery, markOutForDelivery, markReady, placeOrder,
} from '../../services/orders';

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
const orderIds: string[] = [];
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

  const b = await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true, settings: { create: [{ key: 'minOrder', value: 0 }, { key: 'slotCapacity', value: 100 }] } }, select: { id: true } });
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

});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!branchId || !bpId || !productId || !catId || !riderUserId || !addressId) return;
  const orders = { in: orderIds };
  await prisma.notification.deleteMany({ where: { orderId: orders } });
  await prisma.emailLog.deleteMany({ where: { orderId: orders } });
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: orders } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: bpId } });
  await prisma.orderItem.deleteMany({ where: { orderId: orders } });
  await prisma.orderEvent.deleteMany({ where: { orderId: orders } });
  await prisma.order.deleteMany({ where: { id: orders } });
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

const orderInput = (fulfillment: 'delivery' | 'pickup') => ({
  idempotencyKey: crypto.randomUUID(), branchId, fulfillment, slot: 'Today 2:00-3:00 PM', lines: [{ productId, qty: 1 }],
  ...(fulfillment === 'delivery' ? { paymentMethod: 'cod', addressId } : { paymentMethod: 'pay_at_pickup' }),
});

async function place(fulfillment: 'delivery' | 'pickup', input = orderInput(fulfillment)) {
  const order = await placeOrder(customer, input);
  if (!orderIds.includes(order.id)) orderIds.push(order.id);
  return order;
}

async function sentOut() {
  const { id } = await place('delivery');
  await confirmOrder(staff, id);
  await markReady(staff, id);
  await assignRider(staff, id, riderId);
  await markOutForDelivery(staff, id);
  return id;
}

/** Bell titles for one order, oldest first. */
const titles = async (orderId: string) =>
  (await prisma.notification.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } })).map((n) => n.title);
const emailsTried = (orderId: string) => prisma.emailLog.count({ where: { orderId } });

describe('order notification dispatch', () => {
  it('notifies once when an order is placed, and not again when the save is retried', async () => {
    const input = orderInput('pickup');
    const { id, number } = await place('pickup', input);
    await place('pickup', input);
    const rows = await prisma.notification.findMany({ where: { orderId: id } });
    expect(rows).toMatchObject([{ userId: custUserId, title: 'Order placed', readAt: null }]);
    expect(rows[0].body).toContain(number);
    expect(await emailsTried(id)).toBe(1);
  });

  it('does not notify twice when a retry races past the first lookup', async () => {
    // The second save finds the order inside the placing transaction and hands it back.
    const input = orderInput('pickup');
    const { id } = await place('pickup', input);
    vi.mocked(findOrderByKey).mockResolvedValueOnce(null);
    expect((await place('pickup', input)).id).toBe(id);
    expect(await titles(id)).toEqual(['Order placed']);
  });

  it('does not announce or audit a staff order twice when a retry races past the first lookup', async () => {
    const { id: customerId } = await prisma.customer.findUniqueOrThrow({ where: { userId: custUserId }, select: { id: true } });
    const input = { ...orderInput('pickup'), customerId, channel: 'walk_in' };
    const owner: SessionUser = { ...staff, userType: 'super_admin' };
    const { id } = await createStaffOrder(owner, input);
    orderIds.push(id);
    vi.mocked(findOrderByKey).mockResolvedValueOnce(null);
    expect((await createStaffOrder(owner, input)).id).toBe(id);
    expect(await titles(id)).toEqual(['Order confirmed']);
    expect(await prisma.auditLog.count({ where: { entity: 'order', entityId: id } })).toBe(1);
  });

  it('notifies each delivery step once, survives an email failure, and says nothing about a refused step', async () => {
    const id = await sentOut();
    await markDelivered(staff, id);
    for (const again of [confirmOrder, markReady, markOutForDelivery, markDelivered, cancelOrder]) {
      await expect(again(staff, id)).rejects.toThrow();
    }
    expect(await titles(id)).toEqual(['Order placed', 'Order confirmed', 'Order ready', 'Out for delivery', 'Order delivered']);
    const emails = await prisma.emailLog.findMany({ where: { orderId: id } });
    expect(emails).toHaveLength(5);
    expect(emails.every((e) => e.status === 'failed')).toBe(true);
  });

  it('notifies a failed delivery, without the staff reason', async () => {
    const id = await sentOut();
    await markFailedDelivery(staff, id, 'Customer was rude');
    const last = (await prisma.notification.findMany({ where: { orderId: id }, orderBy: { createdAt: 'asc' } })).at(-1)!;
    expect(last.title).toBe('Delivery unsuccessful');
    expect(last.body).not.toContain('rude');
    expect(await emailsTried(id)).toBe(5);
  });

  it('notifies collected only after the right PIN', async () => {
    const { id, pickupPin } = await place('pickup');
    await confirmOrder(staff, id);
    await markReady(staff, id);
    const before = ['Order placed', 'Order confirmed', 'Order ready'];
    await expect(collectAtCounter(staff, id, { pin: pickupPin === '111111' ? '222222' : '111111' })).rejects.toThrow();
    expect(await titles(id)).toEqual(before);
    await collectAtCounter(staff, id, { pin: pickupPin! });
    await expect(collectAtCounter(staff, id, { pin: pickupPin! })).rejects.toThrow();
    expect(await titles(id)).toEqual([...before, 'Order collected']);
    expect(await emailsTried(id)).toBe(4);
  });

  it.each([
    ['staff', (id: string) => cancelOrder(staff, id, 'Out of pork')],
    ['the customer', (id: string) => cancelOwnOrder(customer, id, 'Changed my mind')],
  ])('notifies once when %s cancels', async (_who, cancel) => {
    const { id } = await place('pickup');
    await cancel(id);
    await expect(cancel(id)).rejects.toThrow();
    expect(await titles(id)).toEqual(['Order placed', 'Order cancelled']);
    expect(await emailsTried(id)).toBe(2);
  });

  it('promises pickup, not delivery, in the confirmed email of a pickup order', async () => {
    const confirmedText = async (fulfillment: 'delivery' | 'pickup') => {
      const { id } = await place(fulfillment);
      vi.mocked(sendEmail).mockClear();
      await confirmOrder(staff, id);
      const [{ react }] = vi.mocked(sendEmail).mock.calls[0];
      // Plain text wraps long lines.
      return (await render(react, { plainText: true })).replace(/\s+/g, ' ');
    };
    const pickup = await confirmedText('pickup');
    expect(pickup).not.toMatch(/deliver/i);
    expect(pickup).toContain('ready for pickup');
    const delivery = await confirmedText('delivery');
    expect(delivery).toContain('out for delivery');
    expect(delivery).not.toMatch(/pickup/i);
  });

  it('writes an email for each event that names the order and fits how it is fulfilled', async () => {
    const texts = async (fulfillment: 'delivery' | 'pickup') => {
      const { id, number } = await place(fulfillment);
      await confirmOrder(staff, id);
      vi.mocked(sendEmail).mockClear();
      await markReady(staff, id);
      const [{ subject, react }] = vi.mocked(sendEmail).mock.calls[0];
      const body = (await prisma.notification.findFirstOrThrow({ where: { orderId: id, title: 'Order ready' } })).body;
      const text = await render(react, { plainText: true });
      expect(text).toContain(number);
      return { subject, body, text };
    };
    const pickup = await texts('pickup');
    expect(pickup.subject).toBe('Your order is ready for pickup');
    expect(pickup.body).toContain('ready for pickup');
    expect(pickup.text).toContain('pickup PIN');
    const delivery = await texts('delivery');
    expect(delivery.subject).toBe('Your order is packed');
    expect(delivery.body).not.toContain('pickup');
    expect(delivery.text).not.toContain('pickup');
  });
});
