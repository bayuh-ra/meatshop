// The End of Day figures against a real Postgres (the Neon "test" branch). Orders are inserted directly.
// Only the login session is faked. Everything hangs off two throwaway branches, so the figures are exact.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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

import { GET } from '../../app/api/admin/orders/end-of-day/route';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { addDays, manilaToday } from '../../lib/manila-date';
import type { OrderStatus, PaymentMethod, PaymentStatus } from '../../prisma/generated/enums';
import { createCodRemittance } from '../cod';
import { getDaySummary } from '../end-of-day';

const STAMP = Date.now().toString().slice(-7);
const PLACE = {
  regionCode: `ER${STAMP}`, regionName: 'ZZ region', cityCode: `EC${STAMP}`, cityName: 'ZZ city',
  barangayCode: `EB${STAMP}`, barangayName: 'ZZ barangay', postalCode: '8002',
};
const VIEWER = `ZZ EOD viewer ${STAMP}`; // orders:read only
const REPORTER = `ZZ EOD reporter ${STAMP}`; // reports:read only
const TODAY = manilaToday();
const midnight = new Date(`${TODAY}T00:00:00+08:00`);
const lastMinuteYesterday = new Date(midnight.getTime() - 60_000);

let branchA: string;
let branchB: string;
let customerId: string;
let riderId: string;
let admin: SessionUser;
let staffA: SessionUser;
let ordersOnlyA: SessionUser;
const userIds: string[] = [];
const orderIds: string[] = [];
let held: string;
let toRemit: string;
let seq = 0;

async function makeUser(suffix: string, userType: 'admin' | 'branch_staff', roleName: string | null, branchId: string | null) {
  const role = roleName ? await prisma.role.findUniqueOrThrow({ where: { name: roleName }, select: { id: true, scope: true } }) : null;
  const user = await prisma.user.create({
    data: { email: `zz-eod-${STAMP}-${suffix}@test.local`, name: `ZZ EOD ${suffix}`, emailVerified: true, userType, status: 'active', roleId: role?.id, branchId },
    select: { id: true, email: true },
  });
  userIds.push(user.id);
  const session: SessionUser = { id: user.id, email: user.email, userType, status: 'active', roleId: role?.id ?? null, branchId, roleScope: role?.scope ?? null };
  return session;
}

type Seed = {
  status: OrderStatus; method?: PaymentMethod; paid?: PaymentStatus; cash?: number; refunded?: number;
  placedAt?: Date; completedAt?: Date | null; branchId?: string;
};

/** A 290.00 order; `cash` adds the rider's proof of delivery with that much COD collected. */
async function order({ status, method = 'cod', paid = 'unpaid', cash, refunded = 0, placedAt = new Date(), completedAt, branchId = branchA }: Seed) {
  const n = `ZZE${STAMP}-${++seq}`;
  const done = status === 'delivered' || status === 'collected';
  const { id } = await prisma.order.create({
    data: {
      number: n, idempotencyKey: n, branchId, customerId, riderId: cash ? riderId : null, channel: 'online',
      fulfillment: status === 'collected' ? 'pickup' : 'delivery', status, paymentMethod: method, paymentStatus: paid, slot: 'Today',
      subtotalCents: 20000, storeDiscountCents: 0, specialDiscountCents: 0, cutFeesCents: 0, deliveryFeeCents: 9000, totalCents: 29000,
      walletAppliedCents: 0, amountDueCents: 29000, refundedCents: refunded, pickupPin: '123456', prepMinutes: 15, coldChain: false,
      placedAt, completedAt: completedAt !== undefined ? completedAt : done ? new Date() : null,
    },
    select: { id: true },
  });
  orderIds.push(id);
  if (cash) await prisma.proofOfDelivery.create({ data: { orderId: id, riderId, method: 'pin', pinVerified: true, cashCollectedCents: cash, deliveredAt: new Date() } });
  if (refunded) {
    await prisma.refund.create({ data: { orderId: id, idempotencyKey: n, kind: 'partial', amountCents: refunded, reason: 'ZZ', status: 'completed', createdById: userIds[0] } });
  }
  return id;
}

async function api(as: SessionUser | null, query = '') {
  login.user = as;
  const res = await GET(new Request(`http://test/api/admin/orders/end-of-day${query}`), {});
  return { status: res.status, body: await res.json() };
}

beforeAll(async () => {
  customerId = (await prisma.customer.findFirstOrThrow({ select: { id: true } })).id;
  await prisma.psgcRegion.create({ data: { code: PLACE.regionCode, name: 'ZZ region' } });
  await prisma.psgcCity.create({ data: { code: PLACE.cityCode, regionCode: PLACE.regionCode, name: 'ZZ city', kind: 'city' } });
  await prisma.psgcBarangay.create({ data: { code: PLACE.barangayCode, cityCode: PLACE.cityCode, name: 'ZZ barangay' } });
  const make = (suffix: string) =>
    prisma.branch.create({
      data: {
        code: `ED${STAMP}${suffix}`, name: `ZZ eod ${STAMP} ${suffix}`, phone: '09170000000', status: 'paused', deliveryEnabled: true, pickupEnabled: true,
        address: { create: { ...PLACE, streetAddress: `ZZ eod ${STAMP} ${suffix}`, latitude: 6.75, longitude: 125.35, isDefault: false } },
      },
      select: { id: true },
    });
  branchA = (await make('A')).id;
  branchB = (await make('B')).id;
  admin = await makeUser('adm', 'admin', 'Admin', null);
  // Its own one-permission roles, so the test does not depend on what the test branch's seeded roles hold.
  for (const [name, moduleKey] of [[VIEWER, 'orders'], [REPORTER, 'reports']]) {
    const read = await prisma.permission.findFirstOrThrow({ where: { module: { key: moduleKey }, action: { key: 'read' } }, select: { id: true } });
    await prisma.role.create({ data: { name, scope: 'own_branch', isSystem: false, rolePermissions: { create: { permissionId: read.id } } } });
  }
  staffA = await makeUser('sta', 'branch_staff', REPORTER, branchA);
  ordersOnlyA = await makeUser('ord', 'branch_staff', VIEWER, branchA);
  const riderUser = await makeUser('rdr', 'branch_staff', null, branchA);
  riderId = (await prisma.rider.create({ data: { userId: riderUser.id, vehicle: 'motorcycle', plateNo: 'ZZ-EOD', status: 'online' }, select: { id: true } })).id;

  held = await order({ status: 'delivered', cash: 29000 });
  toRemit = await order({ status: 'delivered', cash: 29000 });
  await order({ status: 'cancelled' });
  await order({ status: 'placed' });
  await order({ status: 'collected', method: 'pay_at_pickup', paid: 'paid', refunded: 4000 });
  // Placed yesterday, handed over at Manila midnight: today's money, not today's order.
  await order({ status: 'collected', method: 'gcash', paid: 'paid', placedAt: lastMinuteYesterday, completedAt: midnight });
  // Finished a minute before Manila midnight: yesterday's.
  await order({ status: 'collected', method: 'pay_at_pickup', paid: 'paid', placedAt: lastMinuteYesterday, completedAt: lastMinuteYesterday });
  await order({ status: 'delivered', method: 'gcash', paid: 'paid', branchId: branchB });
});

afterAll(async () => {
  const addresses = await prisma.branch.findMany({ where: { id: { in: [branchA, branchB].filter(Boolean) } }, select: { addressId: true } });
  await prisma.refund.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.proofOfDelivery.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.auditLog.deleteMany({ where: { branchId: { in: [branchA, branchB] } } });
  await prisma.codRemittance.deleteMany({ where: { branchId: { in: [branchA, branchB] } } });
  await prisma.rider.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.rolePermission.deleteMany({ where: { role: { name: { in: [VIEWER, REPORTER] } } } });
  await prisma.role.deleteMany({ where: { name: { in: [VIEWER, REPORTER] } } });
  await prisma.branch.deleteMany({ where: { id: { in: [branchA, branchB] } } });
  await prisma.address.deleteMany({ where: { id: { in: addresses.flatMap((a) => a.addressId ?? []) } } });
  await prisma.psgcBarangay.deleteMany({ where: { code: PLACE.barangayCode } });
  await prisma.psgcCity.deleteMany({ where: { code: PLACE.cityCode } });
  await prisma.psgcRegion.deleteMany({ where: { code: PLACE.regionCode } });
  await prisma.$disconnect();
});

describe('getDaySummary', () => {
  it('counts the day\'s orders, earned sales and cash for one branch', async () => {
    expect(await getDaySummary(admin, { branchId: branchA, date: TODAY })).toEqual({
      ordersToday: 5,
      // Two delivered, the refunded pickup net of 40.00, and yesterday's order handed over today.
      salesToday: 29000 + 29000 + 25000 + 29000,
      codHeld: 58000,
      codRemitted: 0,
      counterCash: 29000,
      refunds: 4000,
      countsByStatus: { delivered: 2, cancelled: 1, placed: 1, collected: 1 },
    });
  });

  it('moves remitted cash from held to remitted', async () => {
    await createCodRemittance(admin, { riderId, orderIds: [toRemit], amountCents: 29000 });
    expect(await getDaySummary(admin, { branchId: branchA, date: TODAY })).toMatchObject({
      codHeld: 29000, codRemitted: 29000, salesToday: 112000,
    });
    const rows = await prisma.order.findMany({ where: { id: { in: [held, toRemit] } }, select: { id: true, paymentStatus: true } });
    expect(Object.fromEntries(rows.map((r) => [r.id, r.paymentStatus]))).toEqual({ [held]: 'unpaid', [toRemit]: 'paid' });
  });

  it('shows another date only that date\'s figures', async () => {
    expect(await getDaySummary(admin, { branchId: branchA, date: addDays(TODAY, -1) })).toMatchObject({
      ordersToday: 2, salesToday: 29000, counterCash: 29000, codRemitted: 0, refunds: 0, countsByStatus: { collected: 2 },
    });
  });

  it('keeps branch staff to their own branch, whatever branch they ask for', async () => {
    for (const branchId of [undefined, branchB]) {
      expect(await getDaySummary(staffA, { branchId, date: TODAY })).toMatchObject({ ordersToday: 5, salesToday: 112000 });
    }
    expect(await getDaySummary(admin, { branchId: branchB, date: TODAY })).toMatchObject({ ordersToday: 1, salesToday: 29000, codHeld: 0 });
  });
});

describe('end-of-day API', () => {
  it('shows the money totals to reports:read, not to orders:read', async () => {
    const denied = await api(ordersOnlyA);
    expect(denied.status).toBe(403);
    expect(denied.body).not.toHaveProperty('salesToday');
    expect((await api(staffA)).status).toBe(200);
  });

  it('needs a login, defaults to today and refuses a bad date or branch', async () => {
    expect((await api(null)).status).toBe(401);
    expect(await api(staffA)).toMatchObject({ status: 200, body: { ordersToday: 5, salesToday: 112000 } });
    expect((await api(admin, `?branchId=${branchB}&date=${TODAY}`)).body.ordersToday).toBe(1);
    expect((await api(admin, '?date=2026-02-30')).status).toBe(400);
    expect((await api(admin, '?branchId=nope')).status).toBe(400);
  });
});
