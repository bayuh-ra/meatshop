// Refunds against a real Postgres (the Neon "test" branch): the refund rows, what the order has refunded, the stock
// that goes back once, the status and branch guards, and the API route. Only the login session is faked.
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

import { GET, POST } from '../../app/api/admin/orders/[id]/refunds/route';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { HttpError } from '../../lib/http';
import { pickOrderItems } from '../order-picking';
import { createRefund, listOrderRefunds } from '../refunds';
import { cancelOrder, collectAtCounter, createStaffOrder, markReady } from '../orders';

const STAMP = Date.now().toString();
const TAG = `ZZ refunds ${STAMP}`;
const CODE = `RF${STAMP.slice(-6)}`;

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
  catId = (await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-rf-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } })).id;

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
const gained = async (before: number[]) => (await onHand()).map((now, i) => now - before[i]);

type Pick3 = ('picked' | 'short' | 'out_of_stock' | 'removed')[];

// The 2-piece line (₱200), the 1-piece line (₱50) and the 500 g pack (₱200), picked then collected.
async function collectedOrder(statuses: Pick3 = ['picked', 'picked', 'short']) {
  const made = await confirmedOrder();
  const ids = [made.pieces.id, made.single.id, made.weighed.id];
  await pickOrderItems(admin, made.order.id, { items: statuses.map((pickStatus, i) => ({ itemId: ids[i], pickStatus })) });
  await markReady(admin, made.order.id);
  await collect(admin, made.order.id);
  return { ...made, id: made.order.id };
}

const key = () => crypto.randomUUID();
const full = (restock = false) => ({ idempotencyKey: key(), kind: 'full' as const, reason: 'Spoiled on arrival', restock });
const lines = (items: [string, number][], restock = false) => ({
  idempotencyKey: key(), kind: 'partial' as const, reason: 'Wrong cut', restock,
  items: items.map(([orderItemId, amountCents]) => ({ orderItemId, amountCents })),
  amountCents: items.reduce((s, [, a]) => s + a, 0),
});
const amountOnly = (amountCents: number) => ({ idempotencyKey: key(), kind: 'partial' as const, reason: 'Late delivery', restock: false, amountCents });

const saved = (id: string) => prisma.order.findUniqueOrThrow({
  where: { id },
  include: { refunds: { include: { refundItems: true }, orderBy: { id: 'asc' } }, orderEvents: true },
});
const refundAudits = (id: string) => prisma.auditLog.findMany({ where: { entity: 'order', entityId: id, action: 'refund' } });

describe('createRefund', () => {
  it('refunds one line, puts its stock back once and records it', async () => {
    const { id, pieces } = await collectedOrder();
    const before = await onHand();
    const input = lines([[pieces.id, 20000]], true);
    const refund = await createRefund(staffA, id, input);
    expect(refund).toMatchObject({ kind: 'partial', status: 'completed', amountCents: 20000, createdById: staffA.id });
    expect(await gained(before)).toEqual([2, 0, 0]);
    const o = await saved(id);
    expect([o.refundedCents, o.totalCents, o.status, o.paymentStatus]).toEqual([20000, 45000, 'collected', 'paid']);
    expect(o.refunds).toHaveLength(1);
    expect(o.refunds[0].refundItems).toMatchObject([{ orderItemId: pieces.id, amountCents: 20000, restock: true, quantity: 2 }]);
    const events = o.orderEvents.filter((e) => e.type === 'refund');
    expect(events).toMatchObject([{ userId: staffA.id, fromStatus: null, toStatus: null }]);
    expect(events[0].note).toContain('₱200.00');
    expect(events[0].note).toContain(`back in stock: ${TAG} prod 0`);
    expect(await refundAudits(id)).toMatchObject([{ userId: staffA.id, branchId: branchA, oldValues: { refundedCents: 0 }, newValues: { refundedCents: 20000 } }]);
    const moves = await prisma.inventoryMovement.findMany({ where: { branchProductId: { in: branchProductIds }, reason: { contains: o.number }, type: 'refund_restock' } });
    expect(moves.map((m) => Number(m.quantity))).toEqual([2]);
  });

  it('returns the first refund when the same save is retried, changing nothing', async () => {
    const { id, single } = await collectedOrder();
    const input = lines([[single.id, 2000]]);
    const first = await createRefund(staffA, id, input);
    const before = await onHand();
    const again = await createRefund(staffA, id, input);
    expect(again.id).toBe(first.id);
    expect((await saved(id)).refundedCents).toBe(2000);
    expect((await saved(id)).refunds).toHaveLength(1);
    expect(await refundAudits(id)).toHaveLength(1);
    expect(await gained(before)).toEqual([0, 0, 0]);
    // The same key with different money is not a retry.
    const err = await refused(createRefund(staffA, id, { ...input, items: [{ orderItemId: single.id, amountCents: 3000 }], amountCents: 3000 }));
    expect(err.status).toBe(400);
  });

  it('refuses refunding a line twice over, so it is neither paid nor restocked twice', async () => {
    const { id, pieces } = await collectedOrder();
    await createRefund(staffA, id, lines([[pieces.id, 20000]], true));
    const before = await onHand();
    const err = await refused(createRefund(staffA, id, lines([[pieces.id, 20000]], true)));
    expect(err.status).toBe(400);
    expect((await saved(id)).refundedCents).toBe(20000);
    expect(await gained(before)).toEqual([0, 0, 0]);
  });

  it('caps a line at what it was charged across several refunds', async () => {
    const { id, weighed } = await collectedOrder();
    await createRefund(admin, id, lines([[weighed.id, 15000]]));
    expect((await refused(createRefund(admin, id, lines([[weighed.id, 5001]])))).status).toBe(400);
    const before = await onHand();
    await createRefund(admin, id, lines([[weighed.id, 5000]], true));
    expect((await saved(id)).refundedCents).toBe(20000);
    expect(await gained(before)).toEqual([0, 0, 500]);
  });

  it('will not put a whole line back for part of its price', async () => {
    const { id, pieces } = await collectedOrder();
    const before = await onHand();
    const err = await refused(createRefund(staffA, id, lines([[pieces.id, 100]], true)));
    expect(err.fields).toHaveProperty('restock');
    expect((await saved(id)).refundedCents).toBe(0);
    expect(await gained(before)).toEqual([0, 0, 0]);
  });

  it('refunds everything left and restocks the delivered lines; a second full refund does nothing more', async () => {
    const { id, pieces } = await collectedOrder();
    await createRefund(staffA, id, lines([[pieces.id, 20000]], true));
    const before = await onHand();
    const refund = await createRefund(staffA, id, full(true));
    expect(refund).toMatchObject({ kind: 'full', amountCents: 25000 });
    // The 2-piece line went back with its own refund.
    expect(await gained(before)).toEqual([0, 1, 500]);
    const err = await refused(createRefund(staffA, id, full(true)));
    expect(err.status).toBe(400);
    const o = await saved(id);
    expect([o.refundedCents, o.refunds.length]).toEqual([45000, 2]);
    expect(await gained(before)).toEqual([0, 1, 500]);
  });

  it('refunds once when two staff press full refund together', async () => {
    const { id } = await collectedOrder();
    const before = await onHand();
    const results = await Promise.allSettled([createRefund(admin, id, full(true)), createRefund(staffA, id, full(true))]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await saved(id)).refundedCents).toBe(45000);
    expect(await gained(before)).toEqual([2, 1, 500]);
  });

  it('never goes past the order total, including the delivery fee', async () => {
    const { id, single } = await collectedOrder();
    await prisma.order.update({ where: { id }, data: { deliveryFeeCents: 9000, totalCents: 54000, amountDueCents: 54000 } });
    expect((await refused(createRefund(admin, id, amountOnly(54001)))).status).toBe(400);
    await createRefund(admin, id, amountOnly(50000));
    // Only ₱40 of the order is left, though the line itself cost ₱50.
    expect((await refused(createRefund(admin, id, lines([[single.id, 5000]])))).status).toBe(400);
    const stale = await refused(createRefund(admin, id, { ...full(), amountCents: 54000 }));
    expect(stale.status).toBe(400);
    const rest = await createRefund(admin, id, full(true));
    expect(rest.amountCents).toBe(4000);
    const o = await saved(id);
    expect(o.refundedCents).toBe(54000);
    expect(o.refunds.flatMap((r) => r.refundItems).reduce((s, i) => s + i.amountCents, 0)).toBeLessThanOrEqual(4000);
  });

  it('caps cash refunds at the cash due, not the gross total, when the wallet paid part', async () => {
    const { id } = await collectedOrder();
    await prisma.order.update({ where: { id }, data: { walletAppliedCents: 4000, amountDueCents: 41000 } });
    expect((await refused(createRefund(admin, id, amountOnly(41001)))).status).toBe(400);
    expect((await saved(id)).refunds).toHaveLength(0);
    await createRefund(admin, id, amountOnly(1000));
    expect((await createRefund(admin, id, full())).amountCents).toBe(40000);
    expect((await saved(id)).refundedCents).toBe(41000);
  });

  it('never refunds or restocks a removed or out-of-stock line', async () => {
    const { id, pieces, single } = await collectedOrder(['removed', 'out_of_stock', 'picked']);
    const before = await onHand();
    for (const item of [pieces, single]) {
      expect((await refused(createRefund(admin, id, lines([[item.id, 100]])))).status).toBe(400);
    }
    const refund = await createRefund(admin, id, full(true));
    expect(refund.amountCents).toBe(20000);
    expect(await gained(before)).toEqual([0, 0, 500]);
    expect((await saved(id)).refunds[0].refundItems.map((i) => i.orderItemId)).not.toContain(pieces.id);
  });

  it('leaves stock alone without restock, and for lines never marked picked', async () => {
    const { id } = await collectedOrder();
    const before = await onHand();
    await createRefund(admin, id, full(false));
    expect(await gained(before)).toEqual([0, 0, 0]);

    const unpicked = await confirmedOrder();
    await markReady(admin, unpicked.order.id);
    await collect(admin, unpicked.order.id);
    const held = await onHand();
    await createRefund(admin, unpicked.order.id, full(true));
    expect(await gained(held)).toEqual([0, 0, 0]);
  });

  it('refuses an item of another order, saving nothing', async () => {
    const { id, single } = await collectedOrder();
    const other = await collectedOrder();
    const err = await refused(createRefund(admin, id, lines([[single.id, 100], [other.single.id, 100]])));
    expect(err.status).toBe(400);
    expect((await saved(id)).refunds).toHaveLength(0);
    expect((await saved(other.id)).refunds).toHaveLength(0);
  });

  it('refuses an order that has not been handed over', async () => {
    const { order } = await confirmedOrder();
    const err = await refused(createRefund(admin, order.id, full()));
    expect(err.fields).toHaveProperty('status');
    await cancelOrder(admin, order.id);
    expect((await refused(createRefund(admin, order.id, full()))).fields).toHaveProperty('status');
    expect((await saved(order.id)).refundedCents).toBe(0);
  });

  it('refunds a cancelled order that was paid, without restocking it a second time', async () => {
    const { order } = await confirmedOrder();
    await prisma.order.update({ where: { id: order.id }, data: { paymentStatus: 'paid' } });
    await cancelOrder(admin, order.id);
    const before = await onHand();
    expect((await refused(createRefund(admin, order.id, full(true)))).fields).toHaveProperty('restock');
    await createRefund(admin, order.id, full(false));
    expect((await saved(order.id)).refundedCents).toBe(45000);
    expect(await gained(before)).toEqual([0, 0, 0]);
  });

  it('hides the order and its refunds from another branch', async () => {
    const { id } = await collectedOrder();
    expect((await refused(createRefund(staffB, id, full(true)))).status).toBe(404);
    expect((await refused(listOrderRefunds(staffB, id))).status).toBe(404);
    expect((await saved(id)).refunds).toHaveLength(0);
  });
});

describe('/api/admin/orders/[id]/refunds', () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  async function post(as: SessionUser | null, id: string, body: unknown) {
    login.user = as;
    const res = await POST(new Request('http://test/api/admin/orders/x/refunds', { method: 'POST', body: JSON.stringify(body) }), ctx(id));
    return { status: res.status, body: await res.json() };
  }
  async function get(as: SessionUser | null, id: string) {
    login.user = as;
    const res = await GET(new Request('http://test/api/admin/orders/x/refunds'), ctx(id));
    return { status: res.status, body: await res.json() };
  }

  it('needs orders:update to refund, orders:read to list, and a well-formed body', async () => {
    const { id, pieces } = await collectedOrder();
    const good = lines([[pieces.id, 20000]]);
    expect((await post(null, id, good)).status).toBe(401);
    expect((await post(readerA, id, good)).status).toBe(403);
    expect((await post(staffB, id, good)).status).toBe(404);
    const bad = [
      {},
      { ...good, idempotencyKey: 'x' },
      { ...good, amountCents: 100 },
      { ...good, amountCents: undefined },
      { ...good, reason: '   ' },
      { ...good, restock: undefined },
      { ...good, items: [] },
      { ...good, items: [...good.items, ...good.items], amountCents: 40000 },
      { ...amountOnly(100), amountCents: -100 },
      { ...amountOnly(100), amountCents: 1.5 },
      { ...amountOnly(100), restock: true },
      { ...full(), items: good.items },
      { ...good, status: 'completed' },
    ];
    for (const body of bad) expect((await post(staffA, id, body)).status, JSON.stringify(body)).toBe(400);
    expect((await saved(id)).refunds).toHaveLength(0);

    const ok = await post(staffA, id, good);
    expect(ok.status).toBe(201);
    expect(ok.body.refund).toMatchObject({ amountCents: 20000, status: 'completed' });
    expect((await get(null, id)).status).toBe(401);
    const list = await get(readerA, id);
    expect(list.status).toBe(200);
    expect(list.body.refunds).toMatchObject([{ amountCents: 20000, reason: 'Wrong cut', refundItems: [{ orderItemId: pieces.id, amountCents: 20000 }] }]);
    expect(list.body.refunds[0].createdBy.name).toContain('staffA');
  });
});
