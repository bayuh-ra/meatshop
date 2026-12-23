// Order time slots and their capacity, against a real Postgres (the Neon "test" branch). Only Date is faked:
// "now" is Wednesday 10 March 2027, 10:20 in Manila.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/email/send', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { listSlots, type Slot } from '../../lib/orders/slots';
import { cancelOrder, createStaffOrder, placeOrder } from '../orders';
import { saveOpeningHours } from '../opening-hours';

const STAMP = Date.now().toString();
const TAG = `ZZ slots ${STAMP}`;
const CODE = `SL${STAMP.slice(-6)}`;
const NOW = new Date('2027-03-10T10:20:00+08:00');
const at = (day: number, hour: number) => new Date(`2027-03-${day}T${String(hour).padStart(2, '0')}:00:00+08:00`);

let branchId: string;
let productId: string;
let bpId: string;
let catId: string;
let staff: SessionUser;
type Who = { user: SessionUser; customerId: string };
let ana: Who;
let ben: Who;
const userIds: string[] = [];

const session = (id: string, userType: SessionUser['userType']): SessionUser => ({ id, email: '', userType, status: 'active', roleId: null, branchId: null, roleScope: null });
const input = (slotStart?: Date, over: Record<string, unknown> = {}) => ({
  idempotencyKey: crypto.randomUUID(), branchId, fulfillment: 'pickup', paymentMethod: 'pay_at_pickup', slot: 'whatever the client says',
  slotStart: slotStart?.toISOString(), lines: [{ productId, qty: 1 }], ...over,
});

/** Open 09:00 to 17:00 every day except Thursday. */
const hours = () => saveOpeningHours(staff, branchId, { days: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, closed: weekday === 4, open: '09:00', close: '17:00' })) });
const capacity = async (value: number) => {
  await prisma.setting.deleteMany({ where: { branchId, key: 'slotCapacity' } });
  await prisma.setting.create({ data: { key: 'slotCapacity', branchId, value } });
};
const slots = (now = NOW) => listSlots(branchId, 'pickup', now);
const slotAt = async (start: Date): Promise<Slot | undefined> => (await slots()).find((s) => s.slotStart === start.toISOString());
const asap = async (now = NOW) => (await slots(now)).find((s) => s.type === 'asap');
const orderCount = () => prisma.order.count({ where: { branchId } });
const stock = async () => Number((await prisma.inventoryBatch.aggregate({ where: { branchProductId: bpId }, _sum: { quantity: true } }))._sum.quantity);
const full = { status: 409, code: 'SLOT_FULL' };
const badSlot = { status: 400, fields: { slot: expect.any(Array) } };

async function makeCustomer(label: string): Promise<Who> {
  const user = await prisma.user.create({ data: { email: `zz-sl-${STAMP}-${label}@test.local`, name: `ZZ ${label}`, emailVerified: true, userType: 'customer', status: 'active' }, select: { id: true } });
  userIds.push(user.id);
  const customer = await prisma.customer.create({ data: { userId: user.id, firstName: 'ZZ', lastName: label, mobile: '09171234567' }, select: { id: true } });
  return { user: session(user.id, 'customer'), customerId: customer.id };
}

async function clearOrders() {
  const orderIds = (await prisma.order.findMany({ where: { branchId }, select: { id: true } })).map((o) => o.id);
  await prisma.notification.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.emailLog.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: { in: orderIds } } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProduct: { branchId } } });
  await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.orderEvent.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  const admin = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true } });
  staff = session(admin.id, 'super_admin');
  ana = await makeCustomer('ana');
  ben = await makeCustomer('ben');
  branchId = (await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true }, select: { id: true } })).id;
  catId = (await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-sl-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } })).id;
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
  await prisma.inventoryBatch.create({ data: { branchProductId: bpId, initialQuantity: 1000, quantity: 1000, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });
});

beforeEach(async () => {
  vi.setSystemTime(NOW);
  await clearOrders();
  await prisma.setting.deleteMany({ where: { branchId } });
  await prisma.setting.create({ data: { key: 'minOrder', branchId, value: 0 } });
  await prisma.branch.update({ where: { id: branchId }, data: { status: 'active' } });
  await hours();
});

afterAll(async () => {
  vi.useRealTimers();
  await clearOrders();
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: bpId } });
  await prisma.branchProduct.deleteMany({ where: { productId } });
  await prisma.productCategory.deleteMany({ where: { productId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.setting.deleteMany({ where: { branchId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
  await prisma.customer.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

describe('listSlots', () => {
  it('offers ASAP, then hourly slots from an hour ahead to 7 days, inside opening hours', async () => {
    const list = await slots();
    expect(list[0]).toEqual({ type: 'asap', slotStart: null, label: 'ASAP', remaining: 8, available: true });
    // 10:20 + 1 hour: the first slot is 12:00. The last one ends at closing.
    expect(list[1]).toEqual({ type: 'scheduled', slotStart: at(10, 12).toISOString(), label: 'Wed, Mar 10, 12:00 PM – 1:00 PM', remaining: 8, available: true });
    const starts = list.slice(1).map((s) => s.slotStart);
    expect(starts.filter((s) => s! < at(11, 0).toISOString())).toEqual([12, 13, 14, 15, 16].map((h) => at(10, h).toISOString()));
    expect(starts).not.toContain(at(11, 9).toISOString()); // Thursday is closed
    expect(starts.at(-1)).toBe(at(17, 16).toISOString());
  });

  it.each([['before opening', at(10, 8)], ['at closing', at(10, 17)], ['on a closed day', at(11, 12)]])('has no ASAP %s', async (_name, now) => {
    const list = await slots(now);
    expect(list.length).toBeGreaterThan(0);
    expect(list.some((s) => s.type === 'asap')).toBe(false);
  });

  it('is empty when the branch does not take the order, with or without a schedule', async () => {
    await prisma.setting.create({ data: { key: 'deliveryPaused', branchId, value: true } });
    expect(await listSlots(branchId, 'delivery', NOW)).toEqual([]);
    expect((await slots()).length).toBeGreaterThan(0);
    await prisma.branch.update({ where: { id: branchId }, data: { status: 'paused' } });
    expect(await slots()).toEqual([]);
    await prisma.branchHours.deleteMany({ where: { branchId } });
    expect(await slots()).toEqual([]);
    await prisma.branch.update({ where: { id: branchId }, data: { status: 'active' } });
    expect(await listSlots(branchId, 'delivery', NOW)).toEqual([]);
  });

  it('offers only ASAP, with the seats left, while the branch has no schedule', async () => {
    await capacity(2);
    await prisma.branchHours.deleteMany({ where: { branchId } });
    expect(await slots()).toEqual([{ type: 'asap', slotStart: null, label: 'ASAP', remaining: 2, available: true }]);
    await placeOrder(ana.user, input());
    expect(await asap()).toMatchObject({ remaining: 1, available: true });
    await placeOrder(ben.user, input());
    expect(await asap()).toMatchObject({ remaining: 0, available: false });
  });

  it('has no limit when the capacity is 0', async () => {
    await capacity(0);
    await placeOrder(ana.user, input(at(10, 14)));
    await placeOrder(ben.user, input(at(10, 14)));
    expect(await slotAt(at(10, 14))).toMatchObject({ remaining: null, available: true });
  });
});

describe('placing into a slot', () => {
  it('stores the slot with the server\'s own label and uses up a seat until cancelled', async () => {
    await capacity(2);
    const order = await placeOrder(ana.user, input(at(10, 14)));
    expect(order.slotStart).toEqual(at(10, 14));
    expect(order.slot).toBe('Wed, Mar 10, 2:00 PM – 3:00 PM');
    expect(await slotAt(at(10, 14))).toMatchObject({ remaining: 1, available: true });
    await cancelOrder(staff, order.id);
    expect(await slotAt(at(10, 14))).toMatchObject({ remaining: 2 });
  });

  it('marks a full slot unavailable and refuses another order, leaving stock alone', async () => {
    await capacity(1);
    const body = input(at(10, 14));
    const first = await placeOrder(ana.user, body);
    expect(await slotAt(at(10, 14))).toMatchObject({ remaining: 0, available: false });
    const before = await stock();
    await expect(placeOrder(ben.user, input(at(10, 14)))).rejects.toMatchObject(full);
    await expect(createStaffOrder(staff, input(at(10, 14), { customerId: ben.customerId, channel: 'phone' }))).rejects.toMatchObject(full);
    expect(await stock()).toBe(before);
    expect(await orderCount()).toBe(1);
    // A retry of the order that filled it still gets that order.
    expect((await placeOrder(ana.user, body)).id).toBe(first.id);
  });

  it('gives the last seat to only one of two orders placed at once', async () => {
    await capacity(1);
    const before = await stock();
    const results = await Promise.allSettled([placeOrder(ana.user, input(at(10, 14))), placeOrder(ben.user, input(at(10, 14)))]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: full });
    expect(await orderCount()).toBe(1);
    expect(await stock()).toBe(before - 1);
  });

  it('counts an ASAP order against the current hour', async () => {
    await capacity(1);
    const order = await placeOrder(ana.user, input());
    expect(order).toMatchObject({ slot: 'ASAP', slotStart: at(10, 10) });
    expect(await asap()).toMatchObject({ remaining: 0, available: false });
    await expect(placeOrder(ben.user, input())).rejects.toMatchObject(full);
    // The next hour has its own seats.
    expect(await asap(at(10, 11))).toMatchObject({ remaining: 1, available: true });
  });

  it('lets staff take a scheduled slot', async () => {
    const order = await createStaffOrder(staff, input(at(12, 9), { customerId: ana.customerId, channel: 'phone' }));
    expect(order).toMatchObject({ slotStart: at(12, 9), slot: 'Fri, Mar 12, 9:00 AM – 10:00 AM' });
    // The screen retries with the same key and time after a lost response, even once that time is full.
    await capacity(1);
    const body = input(at(12, 10), { customerId: ana.customerId, channel: 'phone' });
    const first = await createStaffOrder(staff, body);
    expect((await createStaffOrder(staff, body)).id).toBe(first.id);
    expect(await orderCount()).toBe(2);
  });

  it.each([
    ['on a closed day', at(11, 12)],
    ['less than an hour ahead', at(10, 11)],
    ['outside opening hours', at(10, 17)],
    ['more than 7 days ahead', at(18, 12)],
    ['not on the hour', new Date('2027-03-10T14:30:00+08:00')],
  ])('refuses a slot %s', async (_name, start) => {
    await expect(placeOrder(ana.user, input(start))).rejects.toMatchObject(badSlot);
    expect(await orderCount()).toBe(0);
  });

  it('refuses ASAP while the branch is closed', async () => {
    vi.setSystemTime(at(10, 20));
    await expect(placeOrder(ana.user, input())).rejects.toMatchObject(badSlot);
  });

  it('takes ASAP, but no scheduled slot, at a branch with no schedule yet', async () => {
    await prisma.branchHours.deleteMany({ where: { branchId } });
    await expect(placeOrder(ana.user, input(at(10, 14)))).rejects.toMatchObject(badSlot);
    expect((await placeOrder(ana.user, input())).slotStart).toEqual(at(10, 10));
  });
});
