// Item-level picking against a real Postgres (the Neon "test" branch): line statuses, the recomputed order money,
// the status and branch guards, and the API route. Stock never moves here. Only the login session is faked.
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

import { PATCH } from '../../app/api/admin/orders/[id]/items/route';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { HttpError } from '../../lib/http';
import { pickOrderItems } from '../order-picking';
import { cancelOrder, collectAtCounter, createStaffOrder, getMyOrder, markDelivered, markReady } from '../orders';

const STAMP = Date.now().toString();
const TAG = `ZZ picking ${STAMP}`;
const CODE = `PK${STAMP.slice(-6)}`;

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
    data: { email: `zz-pick-${STAMP}-${suffix}@test.local`, name, emailVerified: true, userType: 'branch_staff', status: 'active', roleId: role.id, branchId },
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

/** Hand-over with the order's own PIN, the only way to reach `collected`. */
const collect = async (actor: SessionUser, id: string) =>
  collectAtCounter(actor, id, { pin: (await prisma.order.findUniqueOrThrow({ where: { id }, select: { pickupPin: true } })).pickupPin! });

async function refused(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

const stock = async () =>
  Number((await prisma.inventoryBatch.aggregate({ where: { branchProductId: { in: branchProductIds } }, _sum: { quantity: true } }))._sum.quantity);
const row = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { orderItems: true, orderEvents: true } });
const money = (o: { subtotalCents: number; cutFeesCents: number; totalCents: number; amountDueCents: number }) =>
  [o.subtotalCents, o.cutFeesCents, o.totalCents, o.amountDueCents];
const audits = (id: string) => prisma.auditLog.findMany({ where: { entity: 'order', entityId: id, action: 'pick_items' } });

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
  catId = (await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-pk-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } })).id;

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

describe('pickOrderItems', () => {
  it('takes an out-of-stock line off the amount due and leaves the others', async () => {
    const { order, pieces, single, weighed } = await confirmedOrder();
    expect(money(order)).toEqual([45000, 0, 45000, 45000]);
    const before = await stock();
    const result = await pickOrderItems(staffA, order.id, { items: [{ itemId: pieces.id, pickStatus: 'out_of_stock' }] });
    expect(money(result)).toEqual([25000, 0, 25000, 25000]);
    const saved = await row(order.id);
    expect(money(saved)).toEqual([25000, 0, 25000, 25000]);
    const statusOf = (id: string) => saved.orderItems.find((i) => i.id === id)!.pickStatus;
    expect([statusOf(pieces.id), statusOf(single.id), statusOf(weighed.id)]).toEqual(['out_of_stock', 'pending', 'pending']);
    expect(saved.status).toBe('confirmed');
    expect(await stock()).toBe(before);
    const events = saved.orderEvents.filter((e) => e.type === 'weight_change');
    expect(events).toMatchObject([{ userId: staffA.id, fromStatus: null, toStatus: null }]);
    expect(events[0].note).toContain(`${TAG} prod 0`);
    expect(await audits(order.id)).toMatchObject([{ userId: staffA.id, branchId: branchA, oldValues: { totalCents: 45000 }, newValues: { totalCents: 25000 } }]);
  });

  it('keeps the full price of picked and short lines, whatever the scale says', async () => {
    const { order, pieces, single, weighed } = await confirmedOrder();
    const result = await pickOrderItems(staffA, order.id, {
      items: [
        { itemId: pieces.id, pickStatus: 'picked' },
        { itemId: single.id, pickStatus: 'picked' },
        { itemId: weighed.id, pickStatus: 'short', actualWeightG: 430 },
      ],
    });
    expect(money(result)).toEqual([45000, 0, 45000, 45000]);
    const saved = (await row(order.id)).orderItems.find((i) => i.id === weighed.id)!;
    expect(saved).toMatchObject({ pickStatus: 'short', actualWeightG: 430, estWeightG: 500, finalPriceCents: 20000 });
  });

  it('drops the cut fee with its line and puts both back when the line is picked after all', async () => {
    const { order, weighed } = await confirmedOrder();
    await prisma.orderItem.update({ where: { id: weighed.id }, data: { cutFeeCents: 1500, finalPriceCents: 21500 } });
    await prisma.order.update({ where: { id: order.id }, data: { cutFeesCents: 1500, totalCents: 46500, amountDueCents: 46500 } });
    const dropped = await pickOrderItems(admin, order.id, { items: [{ itemId: weighed.id, pickStatus: 'removed' }] });
    expect(money(dropped)).toEqual([25000, 0, 25000, 25000]);
    const restored = await pickOrderItems(admin, order.id, { items: [{ itemId: weighed.id, pickStatus: 'picked' }] });
    expect(money(restored)).toEqual([45000, 1500, 46500, 46500]);
  });

  it('keeps the delivery fee and what the wallet already paid', async () => {
    const { order, single } = await confirmedOrder();
    await prisma.order.update({ where: { id: order.id }, data: { deliveryFeeCents: 9000, totalCents: 54000, walletAppliedCents: 4000, amountDueCents: 50000 } });
    const result = await pickOrderItems(admin, order.id, { items: [{ itemId: single.id, pickStatus: 'out_of_stock' }] });
    expect(money(result)).toEqual([40000, 0, 49000, 45000]);
  });

  it.each(['storeDiscountCents', 'specialDiscountCents'] as const)('throws rather than reprice an order with %s, saving nothing', async (field) => {
    const { order, pieces } = await confirmedOrder();
    await prisma.order.update({ where: { id: order.id }, data: { [field]: 1000, totalCents: 44000, amountDueCents: 44000 } });
    await expect(pickOrderItems(admin, order.id, { items: [{ itemId: pieces.id, pickStatus: 'out_of_stock' }] }))
      .rejects.toThrow('per-line discount proration not implemented');
    const saved = await row(order.id);
    expect(money(saved)).toEqual([45000, 0, 44000, 44000]);
    expect(saved.orderItems.every((i) => i.pickStatus === 'pending')).toBe(true);
  });

  it('adds up right when two pickers save different lines at once', async () => {
    const { order, pieces, single } = await confirmedOrder();
    await Promise.all([
      pickOrderItems(staffA, order.id, { items: [{ itemId: pieces.id, pickStatus: 'out_of_stock' }] }),
      pickOrderItems(admin, order.id, { items: [{ itemId: single.id, pickStatus: 'removed' }] }),
    ]);
    expect(money(await row(order.id))).toEqual([20000, 0, 20000, 20000]);
  });

  it('refuses an order that is not confirmed and changes nothing', async () => {
    const { order, pieces } = await confirmedOrder();
    await markReady(admin, order.id);
    const err = await refused(pickOrderItems(staffA, order.id, { items: [{ itemId: pieces.id, pickStatus: 'out_of_stock' }] }));
    expect(err.status).toBe(400);
    expect(err.fields).toHaveProperty('status');
    const saved = await row(order.id);
    expect(money(saved)).toEqual([45000, 0, 45000, 45000]);
    expect(saved.orderItems.every((i) => i.pickStatus === 'pending')).toBe(true);
    expect(await audits(order.id)).toHaveLength(0);
  });

  it('hides the order from another branch', async () => {
    const { order, pieces } = await confirmedOrder();
    const err = await refused(pickOrderItems(staffB, order.id, { items: [{ itemId: pieces.id, pickStatus: 'picked' }] }));
    expect(err.status).toBe(404);
    expect((await row(order.id)).orderItems.every((i) => i.pickStatus === 'pending')).toBe(true);
  });

  it('refuses another order\'s line and a weight on a line sold by the piece, saving nothing', async () => {
    const { order, pieces, single } = await confirmedOrder();
    const other = await confirmedOrder();
    const foreign = await refused(pickOrderItems(admin, order.id, {
      items: [{ itemId: single.id, pickStatus: 'removed' }, { itemId: other.pieces.id, pickStatus: 'removed' }],
    }));
    expect(foreign.status).toBe(400);
    const weighedPiece = await refused(pickOrderItems(admin, order.id, { items: [{ itemId: pieces.id, pickStatus: 'picked', actualWeightG: 500 }] }));
    expect(weighedPiece.status).toBe(400);
    const saved = await row(order.id);
    expect(saved.orderItems.every((i) => i.pickStatus === 'pending' && i.actualWeightG === null)).toBe(true);
    expect((await row(other.order.id)).orderItems.every((i) => i.pickStatus === 'pending')).toBe(true);
    expect(money(saved)).toEqual([45000, 0, 45000, 45000]);
  });
});

/** Stock on hand of each of the three products: pieces, pieces, grams. */
const onHand = () =>
  Promise.all(branchProductIds.map(async (id) =>
    Number((await prisma.inventoryBatch.aggregate({ where: { branchProductId: id }, _sum: { quantity: true } }))._sum.quantity)));
const gained = async (before: number[]) => (await onHand()).map((now, i) => now - before[i]);

// The 2-piece line, the 1-piece line and the 500 g pack, in that order.
async function pickedOrder(...statuses: ('picked' | 'short' | 'out_of_stock' | 'removed')[]) {
  const made = await confirmedOrder();
  const ids = [made.pieces.id, made.single.id, made.weighed.id];
  await pickOrderItems(admin, made.order.id, { items: statuses.map((pickStatus, i) => ({ itemId: ids[i], pickStatus })) });
  return made.order.id;
}

// Delivery needs a rider and a zone to get here; only the status matters to the restock.
const sendOut = (id: string) => prisma.order.update({ where: { id }, data: { fulfillment: 'delivery', status: 'out_for_delivery' } });

describe('stock when a picked order ends', () => {
  it('puts back only the removed line when delivered, not the picked or out-of-stock ones', async () => {
    const id = await pickedOrder('removed', 'picked', 'out_of_stock');
    await sendOut(id);
    const before = await onHand();
    await markDelivered(admin, id);
    expect(await gained(before)).toEqual([2, 0, 0]);
  });

  it('puts the removed grams back when a pickup is collected, once even if pressed twice', async () => {
    const id = await pickedOrder('out_of_stock', 'short', 'removed');
    await markReady(admin, id);
    const before = await onHand();
    const results = await Promise.allSettled([collect(admin, id), collect(staffA, id)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    await refused(collect(admin, id));
    await refused(cancelOrder(admin, id));
    expect(await gained(before)).toEqual([0, 0, 500]);
  });

  it('puts every line back when cancelled, dropped or not', async () => {
    const id = await pickedOrder('removed', 'picked', 'out_of_stock');
    const before = await onHand();
    await cancelOrder(admin, id);
    expect(await gained(before)).toEqual([2, 1, 500]);
  });

  it('tells the customer which lines were dropped', async () => {
    const id = await pickedOrder('removed', 'picked', 'out_of_stock');
    const { userId } = await prisma.customer.findUniqueOrThrow({ where: { id: customerId }, select: { userId: true } });
    const view = await getMyOrder(session(userId, 'customer'), id);
    expect(view.orderItems.map((i) => i.pickStatus)).toEqual(['removed', 'picked', 'out_of_stock']);
  });
});

describe('PATCH /api/admin/orders/[id]/items', () => {
  async function patch(as: SessionUser | null, id: string, body: unknown) {
    login.user = as;
    const res = await PATCH(new Request('http://test/api/admin/orders/x/items', { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
    return { status: res.status, body: await res.json() };
  }

  it('needs orders:update and a well-formed list', async () => {
    const { order, pieces } = await confirmedOrder();
    const line = { itemId: pieces.id, pickStatus: 'out_of_stock' };
    expect((await patch(null, order.id, { items: [line] })).status).toBe(401);
    expect((await patch(readerA, order.id, { items: [line] })).status).toBe(403);
    for (const bad of [{}, { items: [] }, { items: [line, line] }, { items: [{ ...line, pickStatus: 'gone' }] }, { items: [{ ...line, actualWeightG: 1.5 }] }, { items: [line], totalCents: 1 }]) {
      expect((await patch(staffA, order.id, bad)).status).toBe(400);
    }
    expect((await row(order.id)).orderItems.every((i) => i.pickStatus === 'pending')).toBe(true);
    const ok = await patch(staffA, order.id, { items: [line] });
    expect(ok.status).toBe(200);
    expect(ok.body.order).toMatchObject({ id: order.id, totalCents: 25000, amountDueCents: 25000 });
  });
});
