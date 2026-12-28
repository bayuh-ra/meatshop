// COD remittance and payout statements against a real Postgres (the Neon "test" branch).
// Orders and proofs are inserted directly: recording the cash itself is covered by rider-app.db.test.ts.
// Only the login session is faked. Everything hangs off two throwaway branches.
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

import { GET, POST } from '../../app/api/admin/cod-remittances/route';
import { PAY_RULES, tripEarnings } from '../../components/delivery/helpers';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { HttpError } from '../../lib/http';
import { RIDER_PAY, riderPayCents } from '../../lib/delivery/pay';
import { insertRemittance } from '../../prisma/helper/cod';
import { createCodRemittance, getCodOverview, getPayoutStatement, listRiderCod, listUnrecordedCod } from '../cod';

const STAMP = Date.now().toString().slice(-7);
const PLACE = {
  regionCode: `ZR${STAMP}`, regionName: 'ZZ region', cityCode: `ZC${STAMP}`, cityName: 'ZZ city',
  barangayCode: `ZB${STAMP}`, barangayName: 'ZZ barangay', postalCode: '8002',
};
const VIEWER = `ZZ COD viewer ${STAMP}`; // riders:read
const RIDER_ADMIN = `ZZ COD rider admin ${STAMP}`; // riders:read + riders:update, no cod:remit
const REMITTER = `ZZ COD remitter ${STAMP}`; // riders:read + cod:remit
const REPORTER = `ZZ COD reporter ${STAMP}`; // riders:read + reports:read
const ROLES = [VIEWER, RIDER_ADMIN, REMITTER, REPORTER];
let branchA: string;
let branchB: string;
let customerId: string;
let admin: SessionUser;
let managerA: SessionUser;
let staffB: SessionUser;
let riderAdminA: SessionUser;
let remitterA: SessionUser;
let reporterA: SessionUser;
const userIds: string[] = [];
const orderIds: string[] = [];
let seq = 0;

async function makeUser(suffix: string, userType: 'admin' | 'branch_staff', roleName: string | null, branchId: string | null) {
  const role = roleName ? await prisma.role.findUniqueOrThrow({ where: { name: roleName }, select: { id: true, scope: true } }) : null;
  const user = await prisma.user.create({
    data: { email: `zz-cod-${STAMP}-${suffix}@test.local`, name: `ZZ COD ${suffix}`, emailVerified: true, userType, status: 'active', roleId: role?.id, branchId },
    select: { id: true, email: true },
  });
  userIds.push(user.id);
  const session: SessionUser = { id: user.id, email: user.email, userType, status: 'active', roleId: role?.id ?? null, branchId, roleScope: role?.scope ?? null };
  return session;
}

async function makeRider(suffix: string, branchId: string): Promise<string> {
  const user = await makeUser(`r${suffix}`, 'branch_staff', null, branchId);
  const rider = await prisma.rider.create({ data: { userId: user.id, vehicle: 'motorcycle', plateNo: `ZZ-${suffix}`, status: 'online' }, select: { id: true } });
  return rider.id;
}

type Trip = { cash?: number | null; proof?: boolean; status?: 'delivered' | 'out_for_delivery'; at?: Date; lat?: number; lng?: number };

/** A COD order assigned to the rider; `proof: false` is one staff marked delivered. */
async function trip(riderId: string, { cash = 29000, proof = true, status = 'delivered', at = new Date(), lat, lng }: Trip = {}, branchId = branchA) {
  const n = `ZZC${STAMP}-${++seq}`;
  const order = await prisma.order.create({
    data: {
      number: n, idempotencyKey: n, branchId, customerId, riderId, channel: 'online', fulfillment: 'delivery', status,
      paymentMethod: 'cod', paymentStatus: 'unpaid', deliveryAddress: { line: 'Purok 3, Dawis, Digos City', lat, lng }, slot: 'Today',
      subtotalCents: 20000, storeDiscountCents: 0, specialDiscountCents: 0, cutFeesCents: 0, deliveryFeeCents: 9000, totalCents: 29000,
      walletAppliedCents: 0, amountDueCents: 29000, refundedCents: 0, pickupPin: '123456', prepMinutes: 15, coldChain: false,
      placedAt: at, completedAt: status === 'delivered' ? at : null,
    },
    select: { id: true },
  });
  orderIds.push(order.id);
  if (proof) {
    await prisma.proofOfDelivery.create({ data: { orderId: order.id, riderId, method: 'pin', pinVerified: true, cashCollectedCents: cash, deliveredAt: at } });
  }
  return order.id;
}

async function status(p: Promise<unknown>): Promise<number> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return (err as HttpError).status;
}

const settledBy = async (ids: string[]) =>
  (await prisma.order.findMany({ where: { id: { in: ids } }, select: { codRemittanceId: true } })).map((o) => o.codRemittanceId);
const remittancesOf = (riderId: string) => prisma.codRemittance.findMany({ where: { riderId } });
const heldIds = async (actor: SessionUser, riderId: string) => (await listRiderCod(actor, riderId)).map((o) => o.orderId).sort();

async function api(handler: typeof GET, as: SessionUser | null, query = '', body?: unknown) {
  login.user = as;
  const res = await handler(new Request(`http://test/api/admin/cod-remittances${query}`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }), {});
  return { status: res.status, body: await res.json() };
}

beforeAll(async () => {
  customerId = (await prisma.customer.findFirstOrThrow({ select: { id: true } })).id;
  // Place codes are foreign keys to the PSGC tables, so the test brings its own.
  await prisma.psgcRegion.create({ data: { code: PLACE.regionCode, name: 'ZZ region' } });
  await prisma.psgcCity.create({ data: { code: PLACE.cityCode, regionCode: PLACE.regionCode, name: 'ZZ city', kind: 'city' } });
  await prisma.psgcBarangay.create({ data: { code: PLACE.barangayCode, cityCode: PLACE.cityCode, name: 'ZZ barangay' } });
  const make = (suffix: string) =>
    prisma.branch.create({
      data: {
        code: `CD${STAMP}${suffix}`, name: `ZZ cod ${STAMP} ${suffix}`, phone: '09170000000', status: 'paused', deliveryEnabled: true, pickupEnabled: true,
        address: { create: { ...PLACE, streetAddress: `ZZ cod ${STAMP} ${suffix}`, latitude: 6.75, longitude: 125.35, isDefault: false } },
      },
      select: { id: true },
    });
  branchA = (await make('A')).id;
  branchB = (await make('B')).id;
  admin = await makeUser('adm', 'admin', 'Admin', null);
  // Its own roles, so the test does not depend on what the test branch's seeded roles hold. The cod:remit rows are
  // upserted the way the seed writes them, so the test also runs on a branch that was not re-seeded.
  const codModule = await prisma.module.upsert({ where: { key: 'cod' }, update: {}, create: { key: 'cod', name: 'COD / Remittance', sortOrder: 22 } });
  const remitAction = await prisma.action.upsert({ where: { key: 'remit' }, update: {}, create: { key: 'remit', name: 'Remit', isSystem: true } });
  const remit = await prisma.permission.upsert({
    where: { moduleId_actionId: { moduleId: codModule.id, actionId: remitAction.id } },
    update: {},
    create: { moduleId: codModule.id, actionId: remitAction.id, description: 'cod: remit' },
  });
  const riderPermission = async (action: string) =>
    (await prisma.permission.findFirstOrThrow({ where: { module: { key: 'riders' }, action: { key: action } }, select: { id: true } })).id;
  const [read, update] = [await riderPermission('read'), await riderPermission('update')];
  const reports = (await prisma.permission.findFirstOrThrow({ where: { module: { key: 'reports' }, action: { key: 'read' } }, select: { id: true } })).id;
  for (const [name, ids] of [[VIEWER, [read]], [RIDER_ADMIN, [read, update]], [REMITTER, [read, remit.id]], [REPORTER, [read, reports]]] as const) {
    await prisma.role.create({ data: { name, scope: 'own_branch', isSystem: false, rolePermissions: { create: ids.map((permissionId) => ({ permissionId })) } } });
  }
  managerA = await makeUser('mgr', 'branch_staff', VIEWER, branchA);
  staffB = await makeUser('stb', 'branch_staff', VIEWER, branchB);
  riderAdminA = await makeUser('rad', 'branch_staff', RIDER_ADMIN, branchA);
  remitterA = await makeUser('rem', 'branch_staff', REMITTER, branchA);
  reporterA = await makeUser('rep', 'branch_staff', REPORTER, branchA);
});

afterAll(async () => {
  const addresses = await prisma.branch.findMany({ where: { id: { in: [branchA, branchB].filter(Boolean) } }, select: { addressId: true } });
  await prisma.proofOfDelivery.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.auditLog.deleteMany({ where: { branchId: { in: [branchA, branchB] } } });
  await prisma.codRemittance.deleteMany({ where: { branchId: { in: [branchA, branchB] } } });
  await prisma.rider.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.rolePermission.deleteMany({ where: { role: { name: { in: ROLES } } } });
  await prisma.role.deleteMany({ where: { name: { in: ROLES } } });
  await prisma.branch.deleteMany({ where: { id: { in: [branchA, branchB] } } });
  await prisma.address.deleteMany({ where: { id: { in: addresses.flatMap((a) => a.addressId ?? []) } } });
  await prisma.psgcBarangay.deleteMany({ where: { code: PLACE.barangayCode } });
  await prisma.psgcCity.deleteMany({ where: { code: PLACE.cityCode } });
  await prisma.psgcRegion.deleteMany({ where: { code: PLACE.regionCode } });
  await prisma.$disconnect();
});

describe('unsettled COD', () => {
  it('lists only the rider\'s delivered orders with recorded cash that nobody has received yet', async () => {
    const rider = await makeRider('U', branchA);
    const other = await makeRider('V', branchA);
    const mine = await trip(rider, { cash: 29000 });
    await trip(rider, { proof: false }); // staff marked it delivered: no cash on record
    await trip(rider, { cash: null }); // prepaid
    await trip(other);
    const rows = await listRiderCod(admin, rider);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ orderId: mine, cashCents: 29000 });
    expect(rows[0].number).toContain('ZZC');
    expect((await getCodOverview(admin)).holders.find((h) => h.riderId === rider)).toMatchObject({ heldCents: 29000, orderCount: 1 });
  });

  it('hides another branch\'s rider from branch staff', async () => {
    const rider = await makeRider('H', branchA);
    await trip(rider);
    expect(await status(listRiderCod(staffB, rider))).toBe(404);
    expect((await getCodOverview(staffB)).holders.map((h) => h.riderId)).not.toContain(rider);
    expect((await getCodOverview(managerA)).holders.map((h) => h.riderId)).toContain(rider);
  });
});

describe('cash not recorded', () => {
  it('shows a staff-delivered COD order, which cannot be remitted', async () => {
    const rider = await makeRider('N', branchA);
    const staffDone = await trip(rider, { proof: false });
    const withCash = await trip(rider);
    await trip(rider, { proof: false, status: 'out_for_delivery' });
    expect(await listUnrecordedCod(admin, rider)).toMatchObject([{ orderId: staffDone, riderId: rider, riderName: 'ZZ COD rN', amountDueCents: 29000 }]);
    expect(await heldIds(admin, rider)).toEqual([withCash]);
    expect((await getCodOverview(admin)).unrecorded.map((o) => o.orderId)).toContain(staffDone);
    expect(await status(createCodRemittance(admin, { riderId: rider, orderIds: [staffDone], amountCents: 29000 }))).toBe(409);
    expect(await status(listUnrecordedCod(staffB, rider))).toBe(404);
    expect((await getCodOverview(staffB)).unrecorded.map((o) => o.orderId)).not.toContain(staffDone);
  });
});

describe('remittance', () => {
  it('batches the chosen orders into one remittance and leaves the rest unsettled', async () => {
    const rider = await makeRider('B', branchA);
    const one = await trip(rider, { cash: 29000 });
    const two = await trip(rider, { cash: 15050 });
    const later = await trip(rider, { cash: 10000 });
    const { id } = await createCodRemittance(admin, { riderId: rider, orderIds: [one, two], amountCents: 44050, note: 'Cash' });
    expect(await remittancesOf(rider)).toMatchObject([{ id, amountCents: 44050, branchId: branchA, receivedById: admin.id, note: 'Cash' }]);
    expect(await settledBy([one, two])).toEqual([id, id]);
    expect(await heldIds(admin, rider)).toEqual([later]);
    const overview = await getCodOverview(admin);
    expect(overview.holders.find((h) => h.riderId === rider)).toMatchObject({ heldCents: 10000, orderCount: 1 });
    expect(overview.remittedToday.find((r) => r.id === id)).toMatchObject({ riderId: rider, amountCents: 44050, orderCount: 2 });
    expect(await prisma.auditLog.findFirst({ where: { entity: 'cod_remittance', entityId: id } })).toMatchObject({ userId: admin.id, branchId: branchA });
  });

  it('marks the remitted orders paid and leaves a refunded one as it is', async () => {
    const rider = await makeRider('M', branchA);
    const one = await trip(rider);
    const refunded = await trip(rider);
    const later = await trip(rider);
    await prisma.order.update({ where: { id: refunded }, data: { paymentStatus: 'partially_refunded' } });
    await createCodRemittance(admin, { riderId: rider, orderIds: [one, refunded], amountCents: 58000 });
    const paid = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id }, select: { paymentStatus: true } })).paymentStatus;
    expect([await paid(one), await paid(refunded), await paid(later)]).toEqual(['paid', 'partially_refunded', 'unpaid']);
  });

  it('rejects a second remittance of a settled order and writes nothing', async () => {
    const rider = await makeRider('D', branchA);
    const one = await trip(rider);
    const two = await trip(rider);
    const { id } = await createCodRemittance(admin, { riderId: rider, orderIds: [one], amountCents: 29000 });
    expect(await status(createCodRemittance(admin, { riderId: rider, orderIds: [one], amountCents: 29000 }))).toBe(409);
    expect(await status(createCodRemittance(admin, { riderId: rider, orderIds: [one, two], amountCents: 58000 }))).toBe(409);
    expect(await remittancesOf(rider)).toHaveLength(1);
    expect(await settledBy([one])).toEqual([id]);
    expect(await settledBy([two])).toEqual([null]);
  });

  it('settles the orders once when two submits race', async () => {
    const rider = await makeRider('R', branchA);
    const one = await trip(rider);
    const send = () => createCodRemittance(admin, { riderId: rider, orderIds: [one], amountCents: 29000 });
    const results = await Promise.allSettled([send(), send()]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
    expect(await remittancesOf(rider)).toHaveLength(1);
  });

  it('writes nothing when an order can no longer be settled', async () => {
    const rider = await makeRider('Z', branchA);
    const one = await trip(rider);
    const two = await trip(rider);
    const { id } = await createCodRemittance(admin, { riderId: rider, orderIds: [one], amountCents: 29000 });
    const write = prisma.$transaction((tx) =>
      insertRemittance(
        tx,
        { riderId: rider, branchId: branchA, amountCents: 58000, receivedById: admin.id, receivedAt: new Date() },
        [one, two],
        { moduleId: null, detail: 'ZZ' },
      ),
    );
    expect(await status(write)).toBe(409);
    expect(await remittancesOf(rider)).toMatchObject([{ id }]);
    expect(await settledBy([two])).toEqual([null]);
  });

  it('refuses a wrong amount, another rider\'s order and another branch', async () => {
    const rider = await makeRider('W', branchA);
    const other = await makeRider('X', branchA);
    const mine = await trip(rider);
    const theirs = await trip(other);
    expect(await status(createCodRemittance(admin, { riderId: rider, orderIds: [mine], amountCents: 28999 }))).toBe(400);
    expect(await status(createCodRemittance(admin, { riderId: rider, orderIds: [theirs], amountCents: 29000 }))).toBe(409);
    expect(await status(createCodRemittance(staffB, { riderId: rider, orderIds: [mine], amountCents: 29000 }))).toBe(404);
    expect(await remittancesOf(rider)).toHaveLength(0);
    expect(await settledBy([mine, theirs])).toEqual([null, null]);
  });
});

describe('payout statement', () => {
  it('uses one pay rule', () => {
    expect(tripEarnings).toBe(riderPayCents);
    expect(PAY_RULES).toBe(RIDER_PAY);
  });

  it('adds up tripEarnings over the delivered orders in the period', async () => {
    const rider = await makeRider('P', branchA);
    const day = (d: string, time = '12:00:00') => new Date(`${d}T${time}+08:00`);
    await trip(rider, { at: day('2026-03-02', '00:10:00') }); // no pin: base pay only
    await trip(rider, { at: day('2026-03-04'), lat: 6.77, lng: 125.35, proof: false }); // 2.22 km north, staff-delivered
    await trip(rider, { at: day('2026-03-08', '23:50:00') });
    await trip(rider, { at: day('2026-03-09', '00:10:00') }); // next week
    await trip(rider, { at: day('2026-03-03'), status: 'out_for_delivery', proof: false });
    const statement = await getPayoutStatement(admin, { from: '2026-03-02', to: '2026-03-08' });
    const row = statement.riders.find((r) => r.riderId === rider)!;
    expect(row).toMatchObject({ trips: 3, km: 2.2, baseCents: 3 * PAY_RULES.baseCents });
    expect(row.payCents).toBe(tripEarnings(0) + tripEarnings(2.2) + tripEarnings(0));
    expect(row.days).toEqual([1, 0, 1, 0, 0, 0, 1]);
    expect((await getPayoutStatement(staffB, { from: '2026-03-02', to: '2026-03-08' })).riders.map((r) => r.riderId)).not.toContain(rider);
  });
});

describe('cod-remittances API', () => {
  it('refuses remittance to riders:update without cod:remit', async () => {
    const rider = await makeRider('NOREMIT', branchA);
    const one = await trip(rider);
    expect((await api(POST, riderAdminA, '', { riderId: rider, orderIds: [one], amountCents: 29000 })).status).toBe(403);
    expect(await remittancesOf(rider)).toEqual([]);
  });

  it('hides the cash figures from riders:read alone', async () => {
    const rider = await makeRider('HIDE', branchA);
    await trip(rider);
    for (const query of ['', `?riderId=${rider}`]) {
      const res = await api(GET, managerA, query);
      expect(res.status).toBe(403);
      expect(res.body).not.toHaveProperty('holders');
      expect(res.body).not.toHaveProperty('orders');
    }
  });

  it.each([['reports:read', () => reporterA], ['cod:remit', () => remitterA]])('shows the cash figures to %s', async (_permission, actor) => {
    const rider = await makeRider(`SEE${seq}`, branchA);
    await trip(rider);
    const overview = await api(GET, actor());
    expect(overview.status).toBe(200);
    expect(overview.body.holders.map((h: { riderId: string }) => h.riderId)).toContain(rider);
    expect((await api(GET, actor(), `?riderId=${rider}`)).body.orders).toHaveLength(1);
  });

  it('lets only cod:remit record the cash', async () => {
    const rider = await makeRider('Q', branchA);
    const one = await trip(rider);
    const body = { riderId: rider, orderIds: [one], amountCents: 29000 };
    expect((await api(GET, null)).status).toBe(401);
    const first = await api(GET, reporterA);
    expect(first).toMatchObject({ status: 200 });
    expect(first.body.holders.map((h: { riderId: string }) => h.riderId)).toContain(rider);
    // Payout figures are for those who can manage riders; cod:remit alone does not open them.
    expect((await api(GET, managerA, '?week=this')).status).toBe(403);
    expect((await api(GET, remitterA, '?week=this')).status).toBe(403);
    expect((await api(GET, riderAdminA, '?week=this')).status).toBe(200);
    expect((await api(GET, admin, '?week=this')).body.statement.riders.map((r: { riderId: string }) => r.riderId)).toContain(rider);
    expect((await api(POST, reporterA, '', body)).status).toBe(403);
    expect((await api(POST, remitterA, '', { ...body, orderIds: [one, one] })).status).toBe(400);
    expect((await api(POST, remitterA, '', { ...body, amountCents: 290.5 })).status).toBe(400);
    const saved = await api(POST, remitterA, '', body);
    expect(saved.status).toBe(201);
    expect(await settledBy([one])).toEqual([saved.body.id]);
  });
});
