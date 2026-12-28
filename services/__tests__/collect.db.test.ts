// Pickup hand-over against a real Postgres (the Neon "test" branch): the PIN check, the counter payment, the move to
// collected, the branch and status guards, and the API route. Only the login session is faked.
// Everything hangs off two throwaway branches.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/email/send', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));
const login = vi.hoisted(() => ({ user: null as unknown }));
vi.mock('../../lib/auth/session', async () => {
  const { HttpError } = await import('../../lib/http');
  return {
    requireInternal: async () => {
      if (!login.user) throw new HttpError(401, 'UNAUTHENTICATED', 'Login required');
      return login.user;
    },
  };
});

import { POST } from '../../app/api/admin/orders/[id]/collect/route';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { HttpError } from '../../lib/http';
import { pickOrderItems } from '../order-picking';
import * as orders from '../orders';
import { cancelOrder, collectAtCounter, createStaffOrder, markReady } from '../orders';

const STAMP = Date.now().toString();
const TAG = `ZZ collect ${STAMP}`;
const CODE = `CL${STAMP.slice(-6)}`;

let branchA: string;
let branchB: string;
const addressIds: string[] = [];
let catId: string;
let customerId: string;
let admin: SessionUser;
let staffA: SessionUser;
let staffB: SessionUser;
let readerA: SessionUser;
const productIds: string[] = [];
const branchProductIds: string[] = [];
const orderIds: string[] = [];
const userIds: string[] = [];
const roleNames: string[] = [];

const session = (id: string, userType: SessionUser['userType'], branchId: string | null = null): SessionUser =>
  ({ id, email: '', userType, status: 'active', roleId: null, branchId, roleScope: null });

async function makeStaff(suffix: string, actions: string[], branchId: string): Promise<SessionUser> {
  const permissions = await prisma.permission.findMany({ where: { module: { key: 'orders' }, action: { key: { in: actions } } }, select: { id: true } });
  const name = `${TAG} ${suffix}`;
  const role = await prisma.role.create({
    data: { name, scope: 'own_branch', isSystem: false, rolePermissions: { create: permissions.map((p) => ({ permissionId: p.id })) } },
    select: { id: true },
  });
  roleNames.push(name);
  const user = await prisma.user.create({
    data: { email: `zz-collect-${STAMP}-${suffix}@test.local`, name, emailVerified: true, userType: 'branch_staff', status: 'active', roleId: role.id, branchId },
    select: { id: true },
  });
  userIds.push(user.id);
  return { ...session(user.id, 'branch_staff', branchId), roleId: role.id, roleScope: 'own_branch' };
}

// Three lines: 2 pieces at ₱100, 1 piece at ₱50, and a 500 g weighed pack at ₱400/kg (₱200).
async function confirmedOrder() {
  const order = await createStaffOrder(admin, {
    idempotencyKey: crypto.randomUUID(), branchId: branchA, customerId, channel: 'walk_in', fulfillment: 'pickup',
    paymentMethod: 'pay_at_pickup', slot: 'ASAP',
    lines: [{ productId: productIds[0], qty: 2 }, { productId: productIds[1], qty: 1 }, { productId: productIds[2], qty: 1, weightKg: 0.5 }],
  });
  orderIds.push(order.id);
  const item = (i: number) => order.orderItems.find((it) => it.productId === productIds[i])!;
  return { order, pieces: item(0), single: item(1), weighed: item(2) };
}

async function refused(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

beforeAll(async () => {
  customerId = (await prisma.customer.findFirstOrThrow({ where: { user: { status: 'active' } }, select: { id: true } })).id;
  const superAdmin = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true } });
  admin = session(superAdmin.id, 'super_admin');

  const barangay = await prisma.psgcBarangay.findFirstOrThrow({ include: { city: { include: { province: true, region: true } } } });
  const { city } = barangay;
  // A branch has its own address.
  const branch = async (suffix: string) => {
    const address = await prisma.address.create({
      data: {
        regionCode: city.region.code, regionName: city.region.name, provinceCode: city.province?.code, provinceName: city.province?.name,
        cityCode: city.code, cityName: city.name, barangayCode: barangay.code, barangayName: barangay.name,
        postalCode: '8002', streetAddress: `${TAG} ${suffix}`, latitude: 6.75, longitude: 125.35, isDefault: false,
      },
      select: { id: true },
    });
    addressIds.push(address.id);
    return prisma.branch.create({ data: { code: `${CODE}${suffix}`, name: `${TAG} ${suffix}`, addressId: address.id, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true }, select: { id: true } });
  };
  branchA = (await branch('A')).id;
  // The tests take more orders in one hour than a slot holds by default.
  await prisma.setting.create({ data: { branchId: branchA, key: 'slotCapacity', value: 0 } });
  branchB = (await branch('B')).id;
  catId = (await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-cl-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } })).id;

  const specs = [
    { priceCents: 10000, soldByWeight: false, weightChoicesG: [] as number[], stock: 1000 },
    { priceCents: 5000, soldByWeight: false, weightChoicesG: [], stock: 1000 },
    { priceCents: 40000, soldByWeight: true, weightChoicesG: [500], stock: 100_000 },
  ];
  for (const [i, spec] of specs.entries()) {
    const p = await prisma.product.create({
      data: {
        sku: `${CODE}P${i}`, name: `${TAG} prod ${i}`, posName: `${TAG} prod ${i}`, unit: spec.soldByWeight ? 'kg' : 'piece',
        soldByWeight: spec.soldByWeight, weightChoicesG: spec.weightChoicesG, storage: 'fresh', specialDiscountEligible: false, isActive: true,
        productCategories: { create: { categoryId: catId } },
        branchProducts: { create: [{ branchId: branchA, priceCents: spec.priceCents, isAvailable: true, reorderPoint: 0 }] },
      },
      select: { id: true, branchProducts: { select: { id: true } } },
    });
    productIds.push(p.id);
    branchProductIds.push(p.branchProducts[0].id);
    await prisma.inventoryBatch.create({ data: { branchProductId: p.branchProducts[0].id, initialQuantity: spec.stock, quantity: spec.stock, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });
  }
  staffA = await makeStaff('staffA', ['read', 'update'], branchA);
  staffB = await makeStaff('staffB', ['read', 'update'], branchB);
  readerA = await makeStaff('readerA', ['read'], branchA);
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  const branches = [branchA, branchB].filter(Boolean);
  const orders = orderIds.filter(Boolean);
  await prisma.notification.deleteMany({ where: { orderId: { in: orders } } });
  await prisma.emailLog.deleteMany({ where: { orderId: { in: orders } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: { in: orders } } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: { in: branchProductIds } } });
  await prisma.refundItem.deleteMany({ where: { refund: { orderId: { in: orders } } } });
  await prisma.refund.deleteMany({ where: { orderId: { in: orders } } });
  await prisma.orderItem.deleteMany({ where: { orderId: { in: orders } } });
  await prisma.orderEvent.deleteMany({ where: { orderId: { in: orders } } });
  await prisma.order.deleteMany({ where: { id: { in: orders } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: { in: branchProductIds } } });
  await prisma.branchProduct.deleteMany({ where: { productId: { in: productIds } } });
  await prisma.productCategory.deleteMany({ where: { productId: { in: productIds } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  if (catId) await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.rolePermission.deleteMany({ where: { role: { name: { in: roleNames } } } });
  await prisma.role.deleteMany({ where: { name: { in: roleNames } } });
  await prisma.setting.deleteMany({ where: { branchId: { in: branches } } });
  await prisma.branch.deleteMany({ where: { id: { in: branches } } });
  await prisma.address.deleteMany({ where: { id: { in: addressIds } } });
  await prisma.$disconnect();
});

/** Stock on hand of each of the three products: pieces, pieces, grams. */
const onHand = () =>
  Promise.all(branchProductIds.map(async (id) =>
    Number((await prisma.inventoryBatch.aggregate({ where: { branchProductId: id }, _sum: { quantity: true } }))._sum.quantity)));


async function readyOrder() {
  const made = await confirmedOrder();
  await markReady(admin, made.order.id);
  return { ...made, id: made.order.id, pin: made.order.pickupPin! };
}

const wrongPin = (pin: string) => (pin === '111111' ? '222222' : '111111');

/** Everything a refused hand-over must leave as it was. */
async function snapshot(id: string) {
  const o = await prisma.order.findUniqueOrThrow({ where: { id }, include: { orderEvents: true } });
  const audits = await prisma.auditLog.count({ where: { entity: 'order', entityId: id } });
  return { status: o.status, paymentStatus: o.paymentStatus, completedAt: o.completedAt, events: o.orderEvents.length, audits, stock: await onHand() };
}
const collected = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { orderEvents: true } });
const handOvers = (id: string) => prisma.auditLog.findMany({ where: { entity: 'order', entityId: id, action: 'status_collected' } });

describe('collectAtCounter', () => {
  it('with the right PIN marks the order paid and collected, with one event and one audit row', async () => {
    const { id, pin } = await readyOrder();
    const row = await collectAtCounter(staffA, id, { pin });
    expect([row.status, row.paymentStatus]).toEqual(['collected', 'paid']);
    const o = await collected(id);
    expect([o.status, o.paymentStatus]).toEqual(['collected', 'paid']);
    expect(o.completedAt).not.toBeNull();
    expect(o.orderEvents.filter((e) => e.toStatus === 'collected')).toMatchObject([{ type: 'status_change', fromStatus: 'ready', userId: staffA.id }]);
    const audits = await handOvers(id);
    expect(audits).toMatchObject([{
      userId: staffA.id, branchId: branchA,
      oldValues: { status: 'ready', paymentStatus: 'unpaid' },
      newValues: { status: 'collected', paymentStatus: 'paid', collectedCents: 45000 },
    }]);
    expect(JSON.stringify(audits)).not.toContain(pin);
  });

  it('puts a removed line back in stock at hand-over', async () => {
    const made = await confirmedOrder();
    await pickOrderItems(admin, made.order.id, { items: [{ itemId: made.pieces.id, pickStatus: 'removed' }, { itemId: made.single.id, pickStatus: 'picked' }] });
    await markReady(admin, made.order.id);
    const before = await onHand();
    await collectAtCounter(admin, made.order.id, { pin: made.order.pickupPin! });
    expect((await onHand()).map((now, i) => now - before[i])).toEqual([2, 0, 0]);
  });

  it('refuses a wrong or missing PIN and changes nothing', async () => {
    const made = await confirmedOrder();
    await pickOrderItems(admin, made.order.id, { items: [{ itemId: made.pieces.id, pickStatus: 'removed' }] });
    await markReady(admin, made.order.id);
    const before = await snapshot(made.order.id);
    for (const pin of [wrongPin(made.order.pickupPin!), '', undefined as unknown as string]) {
      const err = await refused(collectAtCounter(staffA, made.order.id, { pin }));
      expect(err.status).toBe(400);
      expect(err.fields).toHaveProperty('pin');
    }
    expect(await snapshot(made.order.id)).toEqual(before);
  });

  it('refuses a delivery order, even with its PIN', async () => {
    const { id, pin } = await readyOrder();
    await prisma.order.update({ where: { id }, data: { fulfillment: 'delivery', paymentMethod: 'cod' } });
    const before = await snapshot(id);
    const err = await refused(collectAtCounter(admin, id, { pin }));
    expect(err.status).toBe(400);
    expect(await snapshot(id)).toEqual(before);
  });

  it('refuses an order that is not ready', async () => {
    const { order } = await confirmedOrder();
    const pin = order.pickupPin!;
    let before = await snapshot(order.id);
    expect((await refused(collectAtCounter(admin, order.id, { pin }))).fields).toHaveProperty('status');
    expect(await snapshot(order.id)).toEqual(before);
    await cancelOrder(admin, order.id);
    before = await snapshot(order.id);
    expect((await refused(collectAtCounter(admin, order.id, { pin }))).fields).toHaveProperty('status');
    expect(await snapshot(order.id)).toEqual(before);
  });

  it('is the only way the service completes a pickup', () => {
    expect(orders).not.toHaveProperty('markCollected');
  });

  it('hides the order from another branch', async () => {
    const { id, pin } = await readyOrder();
    const before = await snapshot(id);
    expect((await refused(collectAtCounter(staffB, id, { pin }))).status).toBe(404);
    expect(await snapshot(id)).toEqual(before);
  });

  it('hands over once when two staff confirm together', async () => {
    const { id, pin } = await readyOrder();
    const results = await Promise.allSettled([collectAtCounter(admin, id, { pin }), collectAtCounter(staffA, id, { pin })]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await collected(id)).orderEvents.filter((e) => e.toStatus === 'collected')).toHaveLength(1);
    expect(await handOvers(id)).toHaveLength(1);
  });

  it('leaves a payment status that is not waiting for cash as it is', async () => {
    const { id, pin } = await readyOrder();
    await prisma.order.update({ where: { id }, data: { paymentStatus: 'refunded' } });
    await collectAtCounter(admin, id, { pin });
    expect((await collected(id)).paymentStatus).toBe('refunded');
    expect(await handOvers(id)).toMatchObject([{ newValues: { paymentStatus: 'refunded', collectedCents: 0 } }]);
  });
});

describe('/api/admin/orders/[id]/collect', () => {
  async function post(as: SessionUser | null, id: string, body: unknown) {
    login.user = as;
    const res = await POST(new Request('http://test/api/admin/orders/x/collect', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
    return { status: res.status, body: await res.json() };
  }

  it('needs orders:update, the own branch and a six-digit PIN', async () => {
    const { id, pin } = await readyOrder();
    expect((await post(null, id, { pin })).status).toBe(401);
    expect((await post(readerA, id, { pin })).status).toBe(403);
    expect((await post(staffB, id, { pin })).status).toBe(404);
    for (const body of [{}, { pin: '12345' }, { pin: 'abcdef' }, { pin: 123456 }, { pin, paymentStatus: 'paid' }, { pin: wrongPin(pin) }]) {
      expect((await post(staffA, id, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await collected(id)).status).toBe('ready');
    const ok = await post(staffA, id, { pin });
    expect(ok.status).toBe(200);
    expect(ok.body.order).toMatchObject({ status: 'collected', paymentStatus: 'paid' });
  });
});
