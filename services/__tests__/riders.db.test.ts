// Riders service against a real Postgres (the Neon "test" branch).
// Everything created here hangs off two throwaway branches and is removed in afterAll.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { HttpError } from '../../lib/http';
import { riderSchema, updateRiderSchema } from '../../schema/rider';
import { createRider, listRiders, updateRider } from '../riders';

// No real verification emails from a test run.
const sendVerificationEmail = vi.hoisted(() => vi.fn());
vi.mock('../../lib/auth/auth', () => ({ auth: { api: { sendVerificationEmail } } }));

const STAMP = Date.now().toString().slice(-7);
const username = (s: string) => `rdr${STAMP}${s}`;
let branchA: string;
let branchB: string;
let admin: SessionUser;

const staffOfA = (): SessionUser => ({ ...admin, userType: 'branch_staff', roleScope: 'own_branch', branchId: branchA });

const input = (branchId: string, s: string, over: Record<string, unknown> = {}) =>
  riderSchema.parse({
    branchId, name: `ZZ Rider ${s}`, username: username(s), email: `${username(s)}@test.local`, password: 'Test-rider-pass-1',
    vehicle: 'motorcycle', plateNo: 'abc 1234', ...over,
  });

async function status(p: Promise<unknown>): Promise<number> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return (err as HttpError).status;
}

const rowOf = async (id: string) => (await listRiders()).find((r) => r.id === id)!;

beforeAll(async () => {
  const make = (suffix: string) =>
    prisma.branch.create({
      data: { code: `RD${STAMP}${suffix}`, name: `ZZ riders ${STAMP} ${suffix}`, phone: '09170000000', status: 'paused', deliveryEnabled: true, pickupEnabled: true },
      select: { id: true },
    });
  branchA = (await make('A')).id;
  branchB = (await make('B')).id;
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'Admin' }, select: { id: true } });
  const actor = await prisma.user.create({
    data: { email: `${username('adm')}@test.local`, username: username('adm'), name: 'ZZ riders admin', emailVerified: true, userType: 'admin', roleId: role.id, status: 'active' },
    select: { id: true, email: true },
  });
  admin = { id: actor.id, email: actor.email, userType: 'admin', status: 'active', roleId: role.id, branchId: null, roleScope: 'all_branches' };
});

afterAll(async () => {
  const users = await prisma.user.findMany({ where: { branchId: { in: [branchA, branchB] } }, select: { id: true } });
  const userId = { in: users.map((u) => u.id) };
  await prisma.rider.deleteMany({ where: { userId } });
  await prisma.session.deleteMany({ where: { userId } });
  await prisma.account.deleteMany({ where: { userId } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.user.deleteMany({ where: { id: admin?.id } });
  await prisma.branch.deleteMany({ where: { id: { in: [branchA, branchB] } } });
  await prisma.$disconnect();
});

describe('riders service against a real database', () => {
  it('creates the login account (Rider role, branch) and the rider row, offline', async () => {
    const { id } = await createRider(admin, input(branchA, 'a'));
    const saved = await prisma.rider.findUniqueOrThrow({
      where: { id },
      select: { status: true, user: { select: { userType: true, status: true, emailVerified: true, branchId: true, role: { select: { name: true } }, accounts: { select: { password: true } } } } },
    });
    expect(saved.status).toBe('offline');
    expect(saved.user).toMatchObject({ userType: 'branch_staff', status: 'active', emailVerified: false, branchId: branchA, role: { name: 'Rider' } });
    expect(saved.user.accounts[0].password).toBeTruthy();
    expect(saved.user.accounts[0].password).not.toBe('Test-rider-pass-1');
    expect(sendVerificationEmail).toHaveBeenCalledWith({ body: expect.objectContaining({ email: `${username('a')}@test.local` }) });

    expect(await rowOf(id)).toMatchObject({
      name: 'ZZ Rider a', username: username('a'), email: `${username('a')}@test.local`, emailVerified: false,
      branchId: branchA, vehicle: 'motorcycle', plateNo: 'ABC 1234', status: 'offline', navApp: null,
    });
  });

  it('refuses a taken username and leaves nothing behind', async () => {
    await createRider(admin, input(branchA, 'dup'));
    const email = `${username('dup2')}@test.local`;
    expect(await status(createRider(admin, input(branchA, 'dup', { email })))).toBe(409);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  it('lists only the asked branch', async () => {
    const { id } = await createRider(admin, input(branchB, 'b'));
    expect((await listRiders(branchB)).map((r) => r.id)).toEqual([id]);
    expect((await listRiders(branchA)).map((r) => r.id)).not.toContain(id);
  });

  it('updates vehicle, plate and nav app, keeping the status', async () => {
    const { id } = await createRider(admin, input(branchA, 'upd'));
    await prisma.rider.update({ where: { id }, data: { status: 'online' } });
    await updateRider(admin, id, updateRiderSchema.parse({ vehicle: 'van', plateNo: 'xyz 9', navApp: 'waze' }));
    expect(await rowOf(id)).toMatchObject({ vehicle: 'van', plateNo: 'XYZ 9', navApp: 'waze', status: 'online' });
    // "offline" means reinstate: it does not knock an active rider offline.
    await updateRider(admin, id, { status: 'offline', navApp: null });
    expect(await rowOf(id)).toMatchObject({ navApp: null, status: 'online' });
  });

  it('suspends and reinstates the rider and the login together', async () => {
    const { id } = await createRider(admin, input(branchA, 'sus'));
    const { userId } = await rowOf(id);
    await prisma.session.create({ data: { userId, token: `zz-${STAMP}-sus`, expiresAt: new Date(Date.now() + 60_000) } });
    const states = () => prisma.rider.findUniqueOrThrow({ where: { id }, select: { status: true, user: { select: { status: true } } } });

    await updateRider(admin, id, { status: 'suspended' });
    expect(await states()).toEqual({ status: 'suspended', user: { status: 'suspended' } });
    expect(await prisma.session.count({ where: { userId } })).toBe(0);

    await updateRider(admin, id, { status: 'offline' });
    expect(await states()).toEqual({ status: 'offline', user: { status: 'active' } });
  });

  it('shows a rider whose login was suspended elsewhere as suspended, and can reinstate them', async () => {
    const { id } = await createRider(admin, input(branchA, 'ext'));
    const { userId } = await rowOf(id);
    await prisma.user.update({ where: { id: userId }, data: { status: 'suspended' } });
    expect((await rowOf(id)).status).toBe('suspended');
    await updateRider(admin, id, { status: 'offline' });
    expect((await rowOf(id)).status).toBe('offline');
  });

  it('cannot re-status a login that LAP IT suspended or that was deactivated', async () => {
    const { id } = await createRider(admin, input(branchA, 'lock'));
    const { userId } = await rowOf(id);
    await prisma.user.update({ where: { id: userId }, data: { status: 'suspended', suspendedByPlatform: true } });
    expect(await status(updateRider(admin, id, { status: 'offline' }))).toBe(403);
    await prisma.user.update({ where: { id: userId }, data: { status: 'deactivated', suspendedByPlatform: false } });
    expect(await status(updateRider(admin, id, { status: 'offline' }))).toBe(403);
    expect(await status(updateRider(admin, id, { status: 'suspended' }))).toBe(403);
  });

  it('keeps branch staff to their own branch', async () => {
    expect(await status(createRider(staffOfA(), input(branchB, 'no')))).toBe(403);
    const other = (await listRiders(branchB))[0];
    expect(await status(updateRider(staffOfA(), other.id, { plateNo: 'NOPE 1' }))).toBe(404);
  });

  // The seeded Rider role holds no permissions; the rule still guards one that has been given some.
  it('refuses an actor who lacks the permissions the Rider role grants', async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'Rider' }, select: { id: true, rolePermissions: true } });
    let added: string | null = null;
    if (role.rolePermissions.length === 0) {
      added = (await prisma.permission.findFirstOrThrow({ where: { module: { key: 'orders' }, action: { key: 'read' } }, select: { id: true } })).id;
      await prisma.rolePermission.create({ data: { roleId: role.id, permissionId: added } });
    }
    try {
      const nobody: SessionUser = { ...staffOfA(), roleId: null };
      expect(await status(createRider(nobody, input(branchA, 'esc')))).toBe(403);
    } finally {
      if (added) await prisma.rolePermission.deleteMany({ where: { roleId: role.id, permissionId: added } });
    }
  });

  it('saves a phone, changes it, leaves it alone when not sent, and clears it', async () => {
    const { id } = await createRider(admin, input(branchA, 'tel', { phone: ' 0917 800 0025 ' }));
    expect((await rowOf(id)).phone).toBe('0917 800 0025');
    await updateRider(admin, id, updateRiderSchema.parse({ phone: '+63 918-111-2222' }));
    expect((await rowOf(id)).phone).toBe('+63 918-111-2222');
    await updateRider(admin, id, updateRiderSchema.parse({ plateNo: 'tel 1' }));
    expect((await rowOf(id)).phone).toBe('+63 918-111-2222');
    await updateRider(admin, id, updateRiderSchema.parse({ phone: '' }));
    expect((await rowOf(id)).phone).toBeNull();
  });

  it('accepts no phone on create and refuses text that is not a phone number', async () => {
    const { id } = await createRider(admin, input(branchA, 'notel', { phone: '' }));
    expect((await rowOf(id)).phone).toBeNull();
    for (const phone of ['abc', '12345', '0917 800 0025 ext']) {
      expect(() => input(branchA, 'bad', { phone })).toThrow('Enter a valid phone number');
      expect(() => updateRiderSchema.parse({ phone })).toThrow('Enter a valid phone number');
    }
  });

  it('rejects an unknown branch and an unknown rider', async () => {
    expect(await status(createRider(admin, input('00000000-0000-4000-8000-0000000000ff', 'x')))).toBe(400);
    expect(await status(updateRider(admin, '00000000-0000-4000-8000-0000000000aa', { plateNo: 'A 1' }))).toBe(404);
  });
});
