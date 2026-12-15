// Customers list and suspend, checked against a real Postgres (the Neon "test" branch).
// Everything created here is tagged "zzdbtest…" and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import { listCustomers, setCustomerStatus } from '../../services/customers';

const TAG = `zzdbtest${Date.now().toString(36)}`;
let actor: SessionUser;
let userId: string;
let customerId: string;
let platformUserId: string;
let platformCustomerId: string;

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

async function makeCustomer(label: string, extra: { suspendedByPlatform?: boolean } = {}) {
  const user = await prisma.user.create({
    data: { email: `${TAG}-${label}@example.test`, username: `${TAG}${label}`.slice(0, 20), emailVerified: true, name: `ZZ ${label}`, userType: 'customer', status: 'active', ...extra },
  });
  const customer = await prisma.customer.create({ data: { userId: user.id, firstName: 'ZZ', lastName: label, mobile: '09171234567' } });
  return { user, customer };
}

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  actor = { id: u.id, email: u.email, userType: 'admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };

  const a = await makeCustomer('main');
  userId = a.user.id;
  customerId = a.customer.id;
  await prisma.wallet.create({ data: { customerId, balanceCents: 12345 } });
  const brgy = await prisma.psgcBarangay.findFirstOrThrow({ include: { city: true } });
  await prisma.address.create({
    data: {
      customerId, label: 'Home', regionCode: brgy.city.regionCode, regionName: 'Region', provinceCode: brgy.city.provinceCode, cityCode: brgy.cityCode, cityName: 'City',
      barangayCode: brgy.code, barangayName: 'Brgy 1', postalCode: '1000', streetAddress: '1 Test St', latitude: 14.5995, longitude: 120.9842, isDefault: true,
    },
  });
  await prisma.session.create({ data: { userId, token: `${TAG}-tok`, expiresAt: new Date(Date.now() + 3600_000) } });

  const b = await makeCustomer('plat', { suspendedByPlatform: true });
  platformUserId = b.user.id;
  platformCustomerId = b.customer.id;
  await prisma.user.update({ where: { id: platformUserId }, data: { status: 'suspended' } });
});

afterAll(async () => {
  const users = await prisma.user.findMany({ where: { email: { startsWith: TAG } }, select: { id: true } });
  const ids = users.map((x) => x.id);
  const customers = await prisma.customer.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  const cids = customers.map((x) => x.id);
  await prisma.address.deleteMany({ where: { customerId: { in: cids } } });
  await prisma.wallet.deleteMany({ where: { customerId: { in: cids } } });
  await prisma.customer.deleteMany({ where: { id: { in: cids } } });
  await prisma.session.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  // audit_logs is append-only in the app; test rows are removed here only.
  await prisma.auditLog.deleteMany({ where: { entity: 'customer', entityId: { in: cids } } });
  await prisma.$disconnect();
});

describe('customers against a real database', () => {
  it('lists a customer with wallet balance and addresses', async () => {
    const row = (await listCustomers()).find((c) => c.id === customerId);
    expect(row).toBeTruthy();
    expect(row).toMatchObject({ userId, firstName: 'ZZ', lastName: 'main', status: 'active', emailVerified: true, walletBalanceCents: 12345, ordersCount: 0, suspendedByPlatform: false });
    expect(row!.addresses).toHaveLength(1);
    expect(row!.addresses[0]).toMatchObject({ label: 'Home', isDefault: true });
    expect(row!.addresses[0].line).toContain('1 Test St');
  });

  it('suspending sets the status, ends sessions and writes one audit row', async () => {
    await setCustomerStatus(actor, customerId, 'suspended');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).status).toBe('suspended');
    expect(await prisma.session.count({ where: { userId } })).toBe(0);
    const logs = await prisma.auditLog.findMany({ where: { entity: 'customer', entityId: customerId } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ action: 'suspend', userId: actor.id, moduleId: null });
    expect(logs[0].newValues).toEqual({ status: 'suspended' });
    expect(logs[0].oldValues).toEqual({ status: 'active' });
  });

  it('reactivating works and is audited', async () => {
    await setCustomerStatus(actor, customerId, 'active');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).status).toBe('active');
    const logs = await prisma.auditLog.findMany({ where: { entity: 'customer', entityId: customerId, action: 'reactivate' } });
    expect(logs).toHaveLength(1);
  });

  it('refuses to reactivate a customer LAP IT suspended (409)', async () => {
    const err = await failure(setCustomerStatus(actor, platformCustomerId, 'active'));
    expect(err.status).toBe(409);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: platformUserId } })).status).toBe('suspended');
  });

  it('refuses branch staff (403) and unknown customers (404)', async () => {
    const staff: SessionUser = { ...actor, userType: 'branch_staff', branchId: 'x', roleScope: 'own_branch' };
    expect((await failure(setCustomerStatus(staff, customerId, 'suspended'))).status).toBe(403);
    expect((await failure(setCustomerStatus(actor, '11111111-1111-4111-8111-111111111111', 'suspended'))).status).toBe(404);
  });
});
