// Rider web app against a real Postgres (the Neon "test" branch), driven through the /api/rider route
// handlers so the rider guard and own-order scoping are covered. Only the login session and object
// storage are faked. Everything hangs off a throwaway branch.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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
vi.mock('../../lib/email/send', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));
// Lets one test break the audit write that runs after a transition has committed.
const audit = vi.hoisted(() => ({ fail: false }));
vi.mock('../../prisma/helper/order', async (actual) => {
  const real = await actual<typeof import('../../prisma/helper/order')>();
  return {
    ...real,
    writeOrderAudit: async (data: Parameters<typeof real.writeOrderAudit>[0]) => {
      if (audit.fail) throw new Error('connection dropped');
      return real.writeOrderAudit(data);
    },
  };
});
const storage = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn() }));
vi.mock('../../lib/storage', async (actual) => ({
  ...(await actual<typeof import('../../lib/storage')>()),
  uploadPodPhoto: storage.upload,
  deletePodPhoto: storage.remove,
}));

import { GET as getMe, PATCH as patchMe } from '../../app/api/rider/me/route';
import { POST as postLocation } from '../../app/api/rider/location/route';
import { GET as getJobs } from '../../app/api/rider/jobs/route';
import { GET as getEarnings } from '../../app/api/rider/earnings/route';
import { GET as getJob } from '../../app/api/rider/orders/[id]/route';
import { POST as postAccept } from '../../app/api/rider/orders/[id]/accept/route';
import { POST as postDecline } from '../../app/api/rider/orders/[id]/decline/route';
import { POST as postPickup } from '../../app/api/rider/orders/[id]/pickup/route';
import { POST as postFail } from '../../app/api/rider/orders/[id]/fail/route';
import { POST as postProof } from '../../app/api/rider/orders/[id]/proof/route';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { assignRider, confirmOrder, markReady, placeOrder } from '../orders';

const STAMP = Date.now().toString();
const TAG = `ZZ rider-app ${STAMP}`;
const CODE = `RA${STAMP.slice(-6)}`;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

let branchId: string;
let catId: string;
let productId: string;
let bpId: string;
let customer: SessionUser;
let addressId: string;
let staff: SessionUser;
type TestRider = { id: string; user: SessionUser };
let a: TestRider;
let b: TestRider;
let noRiderRow: SessionUser;
const userIds: string[] = [];
const orderIds: string[] = [];

const session = (id: string, userType: SessionUser['userType'], branch: string | null = null): SessionUser =>
  ({ id, email: '', userType, status: 'active', roleId: null, branchId: branch, roleScope: null });

async function makeUser(suffix: string): Promise<string> {
  const user = await prisma.user.create({
    data: { email: `zz-ra-${STAMP}-${suffix}@test.local`, name: `ZZ Rider ${suffix}`, emailVerified: false, userType: 'branch_staff', status: 'active', branchId },
    select: { id: true },
  });
  userIds.push(user.id);
  return user.id;
}
async function makeRider(suffix: string): Promise<TestRider> {
  const userId = await makeUser(suffix);
  const rider = await prisma.rider.create({ data: { userId, vehicle: 'motorcycle', plateNo: `ZZ-${suffix}`, status: 'online' }, select: { id: true } });
  return { id: rider.id, user: session(userId, 'branch_staff', branchId) };
}

/** A ready delivery order offered to the rider. */
async function offered(rider: TestRider, deliveryAddress: Record<string, string> = { line: 'Purok 3, Dawis, Digos City' }): Promise<string> {
  const order = await placeOrder(customer, {
    idempotencyKey: crypto.randomUUID(), branchId, fulfillment: 'delivery', paymentMethod: 'cod',
    slot: 'Today 2:00-3:00 PM', addressId, lines: [{ productId, qty: 2 }],
  });
  // The screens under test read whatever text the order holds, including older free-form addresses.
  await prisma.order.update({ where: { id: order.id }, data: { deliveryAddress } });
  orderIds.push(order.id);
  await confirmOrder(staff, order.id);
  await markReady(staff, order.id);
  await assignRider(staff, order.id, rider.id);
  return order.id;
}
async function outForDelivery(rider: TestRider, deliveryAddress?: Record<string, string>): Promise<string> {
  const id = await offered(rider, deliveryAddress);
  await ok(postAccept, id, rider);
  await ok(postPickup, id, rider);
  return id;
}

type Handler = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
async function call(handler: Handler, as: TestRider | SessionUser | null, id = '', body?: unknown, method = 'POST') {
  login.user = as && 'user' in as ? as.user : as;
  const init: RequestInit = body instanceof FormData ? { method, body } : body === undefined ? { method } : { method, body: JSON.stringify(body) };
  const res = await handler(new Request('http://test/api/rider', init), { params: Promise.resolve({ id }) });
  return { status: res.status, body: await res.json() };
}
async function ok(handler: Handler, id: string, as: TestRider, body?: unknown) {
  const res = await call(handler, as, id, body);
  expect(res.body).toMatchObject({ ok: true });
}

function proofForm(fields: Record<string, string>, files: Record<string, Uint8Array> = {}): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  for (const [k, v] of Object.entries(files)) form.set(k, new File([v as BlobPart], `${k}.jpg`));
  return form;
}
const order = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { proofOfDelivery: true, orderEvents: true } });
const jobIds = async (as: TestRider) => (await call(getJobs, as, '', undefined, 'GET')).body.jobs.map((j: { id: string }) => j.id) as string[];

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

  const branch = await prisma.branch.create({ data: { code: `${CODE}B`, name: `${TAG} branch`, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true, settings: { create: [{ key: 'minOrder', value: 0 }, { key: 'slotCapacity', value: 0 }] } }, select: { id: true } });
  branchId = branch.id;
  const c = await prisma.category.create({ data: { name: `${TAG} cat`, slug: `zz-ra-${STAMP}`, sortOrder: 9000, color: '#e10600' }, select: { id: true } });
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
  await prisma.inventoryBatch.create({ data: { branchProductId: bpId, initialQuantity: 200, quantity: 200, expiryDate: new Date('2099-01-01T00:00:00Z'), receivedAt: new Date() } });
  a = await makeRider('A');
  b = await makeRider('B');
  noRiderRow = session(await makeUser('N'), 'branch_staff', branchId);
});

beforeEach(() => {
  storage.upload.mockReset().mockImplementation(async () => `pod/${crypto.randomUUID()}.jpg`);
  storage.remove.mockReset().mockResolvedValue(undefined);
  audit.fail = false;
});

afterAll(async () => {
  // An undefined id would drop its filter and empty the whole table.
  if (!branchId || !bpId || !productId || !catId) return prisma.$disconnect();
  await prisma.proofOfDelivery.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.notification.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.emailLog.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'order', entityId: { in: orderIds } } });
  await prisma.inventoryMovement.deleteMany({ where: { branchProductId: bpId } });
  await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.orderEvent.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.rider.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.inventoryBatch.deleteMany({ where: { branchProductId: bpId } });
  await prisma.branchProduct.deleteMany({ where: { productId } });
  await prisma.productCategory.deleteMany({ where: { productId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.category.deleteMany({ where: { id: catId } });
  await prisma.deliveryZone.deleteMany({ where: { branchId } });
  await prisma.setting.deleteMany({ where: { branchId: branchId } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
  if (addressId) await prisma.address.deleteMany({ where: { id: addressId } });
  await prisma.$disconnect();
});

describe('rider guard', () => {
  it('needs a login and a rider row', async () => {
    expect((await call(getJobs, null, '', undefined, 'GET')).status).toBe(401);
    expect((await call(getJobs, noRiderRow, '', undefined, 'GET')).status).toBe(403);
    expect((await call(getMe, a, '', undefined, 'GET')).body.rider).toMatchObject({ id: a.id, name: 'ZZ Rider A', plateNo: 'ZZ-A', status: 'online' });
  });

  it('refuses a suspended rider', async () => {
    const s = await makeRider('S');
    await prisma.rider.update({ where: { id: s.id }, data: { status: 'suspended' } });
    expect((await call(patchMe, s, '', { online: true }, 'PATCH')).status).toBe(403);
    expect((await prisma.rider.findUniqueOrThrow({ where: { id: s.id } })).status).toBe('suspended');
  });
});

describe('own orders only', () => {
  it('lists only the rider\'s own jobs, without the pickup PIN', async () => {
    const mine = await offered(a);
    const theirs = await offered(b);
    expect(await jobIds(a)).toContain(mine);
    expect(await jobIds(a)).not.toContain(theirs);
    const res = await call(getJobs, a, '', undefined, 'GET');
    expect(JSON.stringify(res.body)).not.toContain((await order(mine)).pickupPin);
  });

  it('answers 404 to another rider for every read and action', async () => {
    const offer = await offered(a);
    const out = await outForDelivery(a);
    const pin = (await order(out)).pickupPin;
    expect((await call(getJob, b, offer, undefined, 'GET')).status).toBe(404);
    for (const [handler, id, body] of [
      [postAccept, offer, undefined],
      [postDecline, offer, undefined],
      [postPickup, offer, undefined],
      [postFail, out, { reason: 'Nope' }],
      [postProof, out, proofForm({ method: 'pin', pin, cashCollectedCents: '29000' })],
    ] as const) {
      expect((await call(handler, b, id, body)).status).toBe(404);
    }
    expect((await order(offer)).riderId).toBe(a.id);
    expect((await order(offer)).status).toBe('ready');
    expect(await order(out)).toMatchObject({ status: 'out_for_delivery', proofOfDelivery: null });
  }, 90_000); // two orders and six route calls against the remote test database
});

describe('offers', () => {
  it('must be accepted before pickup', async () => {
    const id = await offered(a);
    expect((await call(getJob, a, id, undefined, 'GET')).body.job).toMatchObject({ accepted: false, status: 'ready' });
    expect((await call(postPickup, a, id)).status).toBe(409);
    await ok(postAccept, id, a);
    await ok(postAccept, id, a); // a repeated tap changes nothing
    expect((await call(getJob, a, id, undefined, 'GET')).body.job.accepted).toBe(true);
    expect((await order(id)).orderEvents.filter((e) => e.note?.startsWith('Rider accepted'))).toHaveLength(1);
  });

  it('declining clears the rider so dispatch can assign again', async () => {
    const id = await offered(a);
    await ok(postDecline, id, a);
    expect(await order(id)).toMatchObject({ riderId: null, status: 'ready' });
    expect(await jobIds(a)).not.toContain(id);
    await assignRider(staff, id, a.id);
    expect((await call(getJob, a, id, undefined, 'GET')).body.job.accepted).toBe(false);
  });

  it('cannot be declined once accepted', async () => {
    const id = await offered(a);
    await ok(postAccept, id, a);
    expect((await call(postDecline, a, id)).status).toBe(409);
    expect((await order(id)).riderId).toBe(a.id);
  });
});

describe('proof of delivery', () => {
  it('accept -> pickup -> deliver writes the proof and marks the order delivered', async () => {
    const id = await outForDelivery(a);
    const before = await order(id);
    await ok(postProof, id, a, proofForm({ method: 'photo', cashCollectedCents: String(before.amountDueCents) }, { photo: JPEG }));
    const after = await order(id);
    expect(after.status).toBe('delivered');
    expect(after.completedAt).not.toBeNull();
    expect(after.proofOfDelivery).toMatchObject({ riderId: a.id, method: 'photo', pinVerified: false, signatureKey: null, cashCollectedCents: before.amountDueCents });
    expect(after.proofOfDelivery!.photoKey).toMatch(/^pod\//);
  });

  it('takes the PIN only when it matches the order', async () => {
    const id = await outForDelivery(a);
    const { pickupPin } = await order(id);
    const wrong = pickupPin === '111111' ? '222222' : '111111';
    const bad = await call(postProof, a, id, proofForm({ method: 'pin', pin: wrong, cashCollectedCents: String((await order(id)).amountDueCents) }));
    expect(bad.status).toBe(400);
    expect(bad.body.fields).toHaveProperty('pin');
    expect(await order(id)).toMatchObject({ status: 'out_for_delivery', proofOfDelivery: null });

    await ok(postProof, id, a, proofForm({ method: 'pin', pin: pickupPin, cashCollectedCents: String((await order(id)).amountDueCents) }));
    expect((await order(id)).proofOfDelivery).toMatchObject({ method: 'pin', pinVerified: true, photoKey: null });
  });

  it('stores a signature image', async () => {
    const id = await outForDelivery(a);
    const { amountDueCents } = await order(id);
    await ok(postProof, id, a, proofForm({ method: 'signature', cashCollectedCents: String(amountDueCents) }, { signature: JPEG }));
    const pod = (await order(id)).proofOfDelivery!;
    expect(pod.signatureKey).toMatch(/^pod\//);
    expect(pod.photoKey).toBeNull();
  });

  it('needs proof, the full cash and a real image', async () => {
    const id = await outForDelivery(a);
    const due = String((await order(id)).amountDueCents);
    const status = async (form: FormData) => (await call(postProof, a, id, form)).status;
    expect(await status(proofForm({ method: 'photo', cashCollectedCents: due }))).toBe(400);
    expect(await status(proofForm({ method: 'signature', cashCollectedCents: due }))).toBe(400);
    expect(await status(proofForm({ method: 'pin', cashCollectedCents: due }))).toBe(400);
    expect(await status(proofForm({ cashCollectedCents: due }, { photo: JPEG }))).toBe(400);
    expect(await status(proofForm({ method: 'photo' }, { photo: JPEG }))).toBe(400);
    expect(await status(proofForm({ method: 'photo', cashCollectedCents: '1' }, { photo: JPEG }))).toBe(400);
    expect(await status(proofForm({ method: 'photo', cashCollectedCents: due }, { photo: new Uint8Array([1, 2, 3]) }))).toBe(415);
    expect(storage.upload).not.toHaveBeenCalled();
    expect(await order(id)).toMatchObject({ status: 'out_for_delivery', proofOfDelivery: null });
  });

  it('is refused before pickup, and a second delivery changes nothing', async () => {
    const id = await offered(a);
    await ok(postAccept, id, a);
    const form = () => proofForm({ method: 'photo', cashCollectedCents: '29000' }, { photo: JPEG });
    expect((await call(postProof, a, id, form())).status).toBe(400);
    await ok(postPickup, id, a);
    await ok(postProof, id, a, form());
    expect((await call(postProof, a, id, form())).status).toBe(400);
    expect(storage.upload).toHaveBeenCalledTimes(1);
  });

  it('keeps the image when something fails after the delivery was already saved', async () => {
    const id = await outForDelivery(a);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    audit.fail = true;
    const res = await call(postProof, a, id, proofForm({ method: 'photo', cashCollectedCents: '29000' }, { photo: JPEG }));
    logged.mockRestore();
    expect(res.status).toBe(500);
    expect(await order(id)).toMatchObject({ status: 'delivered', proofOfDelivery: { method: 'photo' } });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('writes one proof and removes the spare photo when two submits race', async () => {
    const id = await outForDelivery(a);
    const form = () => proofForm({ method: 'photo', cashCollectedCents: '29000' }, { photo: JPEG });
    login.user = a.user;
    const send = () => postProof(new Request('http://test', { method: 'POST', body: form() }), { params: Promise.resolve({ id }) });
    const results = await Promise.all([send(), send()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(storage.upload.mock.calls.length - storage.remove.mock.calls.length).toBe(1);
    expect((await order(id)).status).toBe('delivered');
  });
});

describe('failed delivery', () => {
  it('stores the reason and keeps the order in the list without blocking the shift', async () => {
    const r = await makeRider('F');
    const id = await outForDelivery(r);
    expect((await call(postFail, r, id, { reason: '  ' })).status).toBe(400);
    await ok(postFail, id, r, { reason: ' Customer unreachable ' });
    const after = await order(id);
    expect(after.status).toBe('failed_delivery');
    expect(after.orderEvents.find((e) => e.toStatus === 'failed_delivery')?.note).toBe('Customer unreachable');
    expect(after.proofOfDelivery).toBeNull();
    expect((await call(getJobs, r, '', undefined, 'GET')).body.jobs).toMatchObject([{ id, status: 'failed_delivery', failReason: 'Customer unreachable' }]);
    expect((await call(getJob, r, id, undefined, 'GET')).body.job).toMatchObject({ status: 'failed_delivery', failReason: 'Customer unreachable' });
    expect((await call(patchMe, r, '', { online: false }, 'PATCH')).status).toBe(200);
  });
});

describe('shift and location', () => {
  it('goes offline and online, but not offline in the middle of a job', async () => {
    const r = await makeRider('T');
    const set = (online: boolean) => call(patchMe, r, '', { online }, 'PATCH');
    expect((await set(false)).body.rider.status).toBe('offline');
    expect((await set(true)).body.rider.status).toBe('online');
    await outForDelivery(r);
    expect((await set(false)).status).toBe(409);
  });

  it('saves the last known position and rejects nonsense', async () => {
    expect((await call(postLocation, a, '', { lat: 6.75, lng: 125.35 })).status).toBe(200);
    const rider = await prisma.rider.findUniqueOrThrow({ where: { id: a.id } });
    expect([Number(rider.latitude), Number(rider.longitude)]).toEqual([6.75, 125.35]);
    expect(rider.lastSeenAt).not.toBeNull();
    expect((await call(postLocation, a, '', { lat: 200, lng: 0 })).status).toBe(400);
  });
});

describe('earnings', () => {
  it('counts the rider\'s own trips and the unremitted cash', async () => {
    const r = await makeRider('E');
    const id = await outForDelivery(r);
    const { amountDueCents } = await order(id);
    await ok(postProof, id, r, proofForm({ method: 'photo', cashCollectedCents: String(amountDueCents) }, { photo: JPEG }));
    const { earnings } = (await call(getEarnings, r, '', undefined, 'GET')).body;
    expect(earnings.trips).toHaveLength(1);
    expect(earnings.trips[0]).toMatchObject({ id, payCents: 6000, codCents: amountDueCents });
    expect(earnings.codHeldCents).toBe(amountDueCents);
    expect(earnings.held.map((h: { id: string }) => h.id)).toEqual([id]);
    expect(earnings.remittedToday).toEqual([]);
  });

  it('names the barangay of a saved-address order, not its province, in the job list and in earnings', async () => {
    const r = await makeRider('AREA');
    const id = await outForDelivery(r, { line: 'Rizal Ave, Dawis, Digos City, Davao del Sur, 8002', barangayName: 'Dawis', provinceName: 'Davao del Sur' });
    const { jobs } = (await call(getJobs, r, '', undefined, 'GET')).body;
    expect(jobs).toMatchObject([{ id, barangayName: 'Dawis' }]);
    const { amountDueCents } = await order(id);
    await ok(postProof, id, r, proofForm({ method: 'photo', cashCollectedCents: String(amountDueCents) }, { photo: JPEG }));
    const { earnings } = (await call(getEarnings, r, '', undefined, 'GET')).body;
    expect(earnings.trips).toMatchObject([{ id, area: 'Dawis' }]);
  });
});
