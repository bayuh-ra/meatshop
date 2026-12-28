// Delivery lifecycle transitions against a real Postgres (the Neon "test" branch): ready, rider
// assignment, failed delivery and pickup collection. Everything hangs off a throwaway branch.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/email/send', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { HttpError } from '../../lib/http';
import {
  assignRider, cancelOrder, confirmOrder, getOrder, collectAtCounter, markDelivered, markFailedDelivery,
  markOutForDelivery, markReady, placeOrder,
} from '../orders';

const STAMP = Date.now().toString();
const TAG = `ZZ order-delivery ${STAMP}`;
const CODE = `OD${STAMP.slice(-6)}`;

let branchId: string;
let catId: string;
let productId: string;
let bpId: string;
let customer: SessionUser;
let addressId: string;
let staff: SessionUser;
let riderA: string;
let riderB: string;
let otherBranchId: string;
let suspendedRider: string;
let lockedLoginRider: string;
let otherBranchRider: string;
const riderUserIds: string[] = [];
const orderIds: string[] = [];

const session = (id: string, userType: SessionUser['userType']): SessionUser => ({ id, email: '', userType, status: 'active', roleId: null, branchId: null, roleScope: null });

async function place(fulfillment: 'delivery' | 'pickup' = 'delivery'): Promise<string> {
  const order = await placeOrder(customer, {
    idempotencyKey: crypto.randomUUID(), branchId, fulfillment, paymentMethod: fulfillment === 'delivery' ? 'cod' : 'pay_at_pickup',
    slot: 'Today 2:00-3:00 PM', addressId: fulfillment === 'delivery' ? addressId : undefined, lines: [{ productId, qty: 2 }],
  });
  orderIds.push(order.id);
  return order.id;
}

async function ready(fulfillment: 'delivery' | 'pickup' = 'delivery'): Promise<string> {
  const id = await place(fulfillment);
  await confirmOrder(staff, id);
  await markReady(staff, id);
  return id;
}

async function outForDelivery(): Promise<string> {
  const id = await ready();
  await assignRider(staff, id, riderA);
  await markOutForDelivery(staff, id);
  return id;
}

async function stock(): Promise<number> {
  const sum = await prisma.inventoryBatch.aggregate({ where: { branchProductId: bpId }, _sum: { quantity: true } });
  return Number(sum._sum.quantity);
}

/** Hand-over with the order's own PIN, the only way to reach `collected`. */
const collect = async (actor: SessionUser, id: string) =>
  collectAtCounter(actor, id, { pin: (await prisma.order.findUniqueOrThrow({ where: { id }, select: { pickupPin: true } })).pickupPin! });

async function status(p: Promise<unknown>): Promise<number> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return (err as HttpError).status;
}

const riderEvents = (orderId: string) => prisma.orderEvent.findMany({ where: { orderId, type: 'rider' } });

async function makeRider(suffix: string, at: { branchId?: string; status?: 'online' | 'suspended'; userStatus?: 'active' | 'suspended' } = {}): Promise<string> {
  const user = await prisma.user.create({
    data: { email: `zz-od-${STAMP}-${suffix}@test.local`, name: `ZZ Rider ${suffix}`, emailVerified: false, userType: 'branch_staff', status: at.userStatus ?? 'active', branchId: at.branchId ?? branchId },
    select: { id: true },
  });
  riderUserIds.push(user.id);
  const rider = await prisma.rider.create({ data: { userId: user.id, vehicle: 'motorcycle', plateNo: `ZZ-${suffix}`, status: at.status ?? 'online' }, select: { id: true } });
  return rider.id;
}

beforeAll(async () => {
  const cust = await prisma.customer.findFirstOrThrow({ select: { id: true, userId: true } });
  customer = session(cust.userId, 'customer');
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
  staff = session(admin.id, 'admin');

  const b = await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true, settings: { create: [{ key: 'minOrder', value: 0 }, { key: 'slotCapacity', value: 0 }] } }, select: { id: true } });
  branchId = b.id;
  const c = await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-od-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } });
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
  bpId = p.branchProducts[0].id;
  await prisma.deliveryZone.create({ data: { branchId, name: `${TAG} zone`, fromKm: 0, radiusKm: 5, feeModel: 'flat', flatFeeCents: 9000, minOrderCents: 0, etaMins: 45, isActive: true } });
  await prisma.inventoryBatch.create({ data: { branchProductId: bpId, initialQuantity: 100, quantity: 100, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });
  riderA = await makeRider('A');
  riderB = await makeRider('B');
  const other = await prisma.branch.create({ data: { code: `${CODE}C`, name: `${TAG} other branch`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true, settings: { create: { key: 'minOrder', value: 0 } } }, select: { id: true } });
  otherBranchId = other.id;
  suspendedRider = await makeRider('S', { status: 'suspended' });
  lockedLoginRider = await makeRider('L', { userStatus: 'suspended' });
  otherBranchRider = await makeRider('O', { branchId: otherBranchId });
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!branchId || !otherBranchId || !bpId || !productId || !catId) return prisma.$disconnect();
  await prisma.notification.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.emailLog.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: { in: orderIds } } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: bpId } });
  await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.orderEvent.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.rider.deleteMany({ where: { userId: { in: riderUserIds } } });
  await prisma.user.deleteMany({ where: { id: { in: riderUserIds } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: bpId } });
  await prisma.branchProduct.deleteMany({ where: { productId } });
  await prisma.productCategory.deleteMany({ where: { productId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.deliveryZone.deleteMany({ where: { branchId } });
  await prisma.setting.deleteMany({ where: { branchId: { in: [branchId, otherBranchId] } } });
  await prisma.branch.deleteMany({ where: { id: { in: [branchId, otherBranchId] } } });
  if (addressId) await prisma.address.deleteMany({ where: { id: addressId } });
  await prisma.$disconnect();
});

describe('delivery lifecycle', () => {
  it('runs ready -> assigned -> out_for_delivery -> delivered', async () => {
    const id = await place();
    await confirmOrder(staff, id);
    expect((await markReady(staff, id)).status).toBe('ready');

    const assigned = await assignRider(staff, id, riderA);
    expect(assigned).toMatchObject({ status: 'ready', riderId: riderA });
    const events = await riderEvents(id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ userId: staff.id, note: 'Rider assigned: ZZ Rider A (ZZ-A)' });
    const audit = await prisma.auditLog.findMany({ where: { entity: 'order', entityId: id, action: 'assign_rider' } });
    expect(audit).toHaveLength(1);

    expect((await markOutForDelivery(staff, id)).status).toBe('out_for_delivery');
    expect((await markDelivered(staff, id)).status).toBe('delivered');
    const trail = (await getOrder(staff, id)).orderEvents.filter((e) => e.type === 'status_change').map((e) => e.toStatus);
    expect(trail).toEqual(['placed', 'confirmed', 'ready', 'out_for_delivery', 'delivered']);
  });

  it('rejects ready before the order is confirmed, and failed before it is out', async () => {
    const id = await place();
    expect(await status(markReady(staff, id))).toBe(400);
    expect(await status(markFailedDelivery(staff, id, 'No one home'))).toBe(400);
    expect(await status(collect(staff, id))).toBe(400);
  });

  it('needs a rider before a delivery order goes out', async () => {
    const id = await ready();
    expect(await status(markOutForDelivery(staff, id))).toBe(400);
    expect((await getOrder(staff, id)).status).toBe('ready');
  });

  it('cancels a ready order and restocks', async () => {
    const before = await stock();
    const id = await ready();
    expect((await cancelOrder(staff, id, 'Changed mind')).status).toBe('cancelled');
    expect(await stock()).toBe(before);
  });
});

describe('rider assignment', () => {
  it('is only allowed while ready or failed', async () => {
    const confirmed = await place();
    await confirmOrder(staff, confirmed);
    expect(await status(assignRider(staff, confirmed, riderA))).toBe(400);

    const delivered = await outForDelivery();
    expect(await status(assignRider(staff, delivered, riderA))).toBe(400);
    await markDelivered(staff, delivered);
    expect(await status(assignRider(staff, delivered, riderA))).toBe(400);
  });

  it('refuses a pickup order, an unknown rider and an unknown order', async () => {
    expect(await status(assignRider(staff, await ready('pickup'), riderA))).toBe(400);
    expect(await status(assignRider(staff, await ready(), '00000000-0000-4000-8000-0000000000aa'))).toBe(400);
    expect(await status(assignRider(staff, '00000000-0000-4000-8000-0000000000ab', riderA))).toBe(404);
  });

  it('is idempotent for the same rider and refuses a different one', async () => {
    const id = await ready();
    await assignRider(staff, id, riderA);
    expect((await assignRider(staff, id, riderA)).riderId).toBe(riderA);
    expect(await riderEvents(id)).toHaveLength(1);
    expect(await status(assignRider(staff, id, riderB))).toBe(409);
    expect((await getOrder(staff, id)).riderId).toBe(riderA);
  });

  it('lets only one of two concurrent assigns win', async () => {
    const id = await ready();
    const results = await Promise.allSettled([assignRider(staff, id, riderA), assignRider(staff, id, riderB)]);
    const won = results.filter((r) => r.status === 'fulfilled');
    const lost = results.filter((r) => r.status === 'rejected');
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect((lost[0].reason as HttpError).status).toBe(409);
    expect((await getOrder(staff, id)).riderId).toBe(won[0].value.riderId);
    expect(await riderEvents(id)).toHaveLength(1);
  });
});

describe('who may be assigned', () => {
  it('replaces the rider on a failed delivery so it can be re-dispatched', async () => {
    const id = await outForDelivery();
    await markFailedDelivery(staff, id, 'Rider had a flat tyre');

    expect(await assignRider(staff, id, riderB)).toMatchObject({ status: 'failed_delivery', riderId: riderB });
    const events = await riderEvents(id);
    expect(events.map((e) => e.note)).toContain('Rider reassigned: ZZ Rider B (ZZ-B)');
    const audit = await prisma.auditLog.findMany({ where: { entity: 'order', entityId: id, action: 'assign_rider' }, orderBy: { createdAt: 'desc' } });
    expect(audit[0]).toMatchObject({ oldValues: { riderId: riderA }, newValues: { riderId: riderB } });
    expect((await markOutForDelivery(staff, id)).status).toBe('out_for_delivery');
  });

  it('rejects a suspended rider, whether the rider or the login is suspended', async () => {
    const id = await ready();
    expect(await status(assignRider(staff, id, suspendedRider))).toBe(400);
    expect(await status(assignRider(staff, id, lockedLoginRider))).toBe(400);
    expect((await getOrder(staff, id)).riderId).toBeNull();
    expect(await riderEvents(id)).toHaveLength(0);
  });

  it('rejects a rider from another branch', async () => {
    const id = await ready();
    expect(await status(assignRider(staff, id, otherBranchRider))).toBe(400);
    expect((await getOrder(staff, id)).riderId).toBeNull();
  });

  it('keeps branch staff to their own branch', async () => {
    const id = await ready();
    const outsider: SessionUser = { ...staff, userType: 'branch_staff', branchId: otherBranchId };
    expect(await status(assignRider(outsider, id, riderA))).toBe(404);
    expect(await status(cancelOrder(outsider, id))).toBe(404);
    expect((await getOrder(staff, id))).toMatchObject({ status: 'ready', riderId: null });
  });
});

describe('an assigned rider who can no longer deliver', () => {
  const suspend = (id: string) => prisma.rider.update({ where: { id }, data: { status: 'suspended' } });
  const move = async (id: string) => {
    const { userId } = await prisma.rider.findUniqueOrThrow({ where: { id }, select: { userId: true } });
    await prisma.user.update({ where: { id: userId }, data: { branchId: otherBranchId } });
  };

  it.each([['suspended', suspend], ['moved to another branch', move]] as const)('is not sent out once %s, and can be replaced at ready', async (_why, spoil) => {
    const id = await ready();
    const gone = await makeRider(`G${crypto.randomUUID().slice(0, 6)}`);
    await assignRider(staff, id, gone);
    await spoil(gone);

    expect(await status(markOutForDelivery(staff, id))).toBe(400);
    expect((await getOrder(staff, id)).status).toBe('ready');

    expect(await assignRider(staff, id, riderB)).toMatchObject({ status: 'ready', riderId: riderB });
    expect((await riderEvents(id)).map((e) => e.note)).toContain('Rider reassigned: ZZ Rider B (ZZ-B)');
    expect((await markOutForDelivery(staff, id)).status).toBe('out_for_delivery');
  });
});

describe('reading one order', () => {
  it('hides another branch\'s order from branch staff', async () => {
    const id = await place();
    const outsider: SessionUser = { ...staff, userType: 'branch_staff', branchId: otherBranchId };
    expect(await status(getOrder(outsider, id))).toBe(404);
    expect((await getOrder({ ...outsider, branchId }, id)).id).toBe(id);
  });
});

describe('failed delivery', () => {
  it('records the reason and keeps the stock out through a re-dispatch', async () => {
    const id = await outForDelivery();
    const taken = await stock();

    const failed = await markFailedDelivery(staff, id, '  No one home  ');
    expect(failed.status).toBe('failed_delivery');
    expect(failed.cancelReason).toBeNull();
    expect(failed.orderEvents.find((e) => e.toStatus === 'failed_delivery')?.note).toBe('No one home');
    expect(await stock()).toBe(taken);

    expect((await assignRider(staff, id, riderA)).status).toBe('failed_delivery');
    expect((await markOutForDelivery(staff, id)).status).toBe('out_for_delivery');
    expect(await stock()).toBe(taken);
  });

  it('needs a reason', async () => {
    const id = await outForDelivery();
    expect(await status(markFailedDelivery(staff, id, '   '))).toBe(400);
    expect((await getOrder(staff, id)).status).toBe('out_for_delivery');
  });

  it('restocks exactly once when a failed delivery is cancelled', async () => {
    const before = await stock();
    const id = await outForDelivery();
    await markFailedDelivery(staff, id, 'Wrong address');
    expect(await stock()).toBe(before - 2);

    expect((await cancelOrder(staff, id, 'Gave up')).status).toBe('cancelled');
    expect(await stock()).toBe(before);
    expect(await status(cancelOrder(staff, id))).toBe(400);
    expect(await stock()).toBe(before);
  });
});

describe('pickup', () => {
  it('goes ready -> collected and stamps completedAt', async () => {
    const collected = await collect(staff, await ready('pickup'));
    expect(collected.status).toBe('collected');
    expect(collected.completedAt).not.toBeNull();
  });

  it('never goes out for delivery', async () => {
    const id = await ready('pickup');
    expect(await status(markOutForDelivery(staff, id))).toBe(400);
    expect((await getOrder(staff, id)).status).toBe('ready');
  });

  it('keeps delivery orders from being marked collected', async () => {
    const id = await ready();
    expect(await status(collect(staff, id))).toBe(400);
    expect((await getOrder(staff, id)).status).toBe('ready');
  });
});
