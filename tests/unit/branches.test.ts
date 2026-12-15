import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    branch: { findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn() },
    planLimit: { findUnique: vi.fn() },
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
  },
}));
vi.mock('../../lib/db', () => ({ prisma }));
const { fillBranchProducts } = vi.hoisted(() => ({ fillBranchProducts: vi.fn() }));
vi.mock('../../services/product-rows', () => ({ fillBranchProducts }));

import { branchSchema, updateBranchSchema } from '../../schema/branch';
import { createBranch, updateBranch } from '../../services/branches';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user = (o: Partial<SessionUser>): SessionUser => ({
  id: 'actor',
  email: 'a@x.com',
  userType: 'admin',
  status: 'active',
  roleId: 'r-sa',
  branchId: null,
  roleScope: 'all_branches',
  ...o,
});
const admin = user({});
const managerA = user({ userType: 'branch_staff', roleScope: 'own_branch', roleId: 'r-mgr', branchId: id(99) });
const base = { code: 'DGS-1', name: 'Digos branch', phone: '082-553-1001' };
const p2002 = Object.assign(new Error('dup'), { code: 'P2002' });

const limit = (value: number | null) => prisma.planLimit.findUnique.mockResolvedValue(value === null ? null : { key: 'branches', value });
const openCount = (n: number) => prisma.branch.count.mockResolvedValue(n);

async function expectHttp(p: Promise<unknown>, status: number, code?: string) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(HttpError);
  expect((err as HttpError).status).toBe(status);
  if (code) expect((err as HttpError).code).toBe(code);
  return err as HttpError;
}

beforeEach(() => {
  vi.clearAllMocks();
  prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));
  prisma.branch.create.mockResolvedValue({ id: id(1) });
  prisma.branch.update.mockResolvedValue({ id: id(1) });
  limit(1);
  openCount(0);
});

describe('branch schemas', () => {
  it('trims and uppercases the code and fills defaults', () => {
    const v = branchSchema.parse({ code: ' dgs-1 ', name: 'Digos', phone: '082-553-1001' });
    expect(v.code).toBe('DGS-1');
    expect(v.status).toBe('active');
    expect(v.deliveryEnabled).toBe(false);
    expect(v.pickupEnabled).toBe(false);
  });
  it('rejects a one-letter code and a code with a space', () => {
    expect(branchSchema.safeParse({ ...base, code: 'a' }).success).toBe(false);
    expect(branchSchema.safeParse({ ...base, code: 'DG S' }).success).toBe(false);
  });
  it('treats an empty email as not given', () => expect(branchSchema.parse({ ...base, email: '' }).email).toBeUndefined());
  it('an emptied optional field in an edit means clear it (null)', () => {
    const v = updateBranchSchema.parse({ email: '', openingHours: ' ', pickupInstructions: '' });
    expect(v).toEqual({ email: null, openingHours: null, pickupInstructions: null });
  });
  it('rejects an email over 254 characters when adding', () =>
    expect(branchSchema.safeParse({ ...base, email: `${'a'.repeat(250)}@x.com` }).success).toBe(false));
  it('rejects an empty update', () => expect(updateBranchSchema.safeParse({}).success).toBe(false));
});

describe('products at a new branch', () => {
  it('are added when a branch is created active, not when paused', async () => {
    await createBranch(admin, branchSchema.parse(base));
    expect(fillBranchProducts).toHaveBeenCalledWith('actor', id(1), prisma);
    fillBranchProducts.mockClear();
    await createBranch(admin, branchSchema.parse({ ...base, status: 'paused' }));
    expect(fillBranchProducts).not.toHaveBeenCalled();
  });
  it.each([['paused', 'active', 1], ['closed', 'active', 1], ['active', 'active', 0], ['active', 'paused', 0]] as const)('status %s to %s fills %i time(s)', async (from, to, times) => {
    prisma.branch.findUnique.mockResolvedValue({ id: id(1), status: from });
    await updateBranch(admin, id(1), updateBranchSchema.parse({ status: to }));
    expect(fillBranchProducts).toHaveBeenCalledTimes(times);
  });
  it('are left alone when only the name changes', async () => {
    prisma.branch.findUnique.mockResolvedValue({ id: id(1), status: 'active' });
    await updateBranch(admin, id(1), updateBranchSchema.parse({ name: 'New name' }));
    expect(fillBranchProducts).not.toHaveBeenCalled();
  });
});

describe('createBranch', () => {
  it('saves empty optional fields as null', async () => {
    await expect(createBranch(admin, branchSchema.parse(base))).resolves.toEqual({ id: id(1) });
    expect(prisma.branch.create.mock.calls[0][0].data).toMatchObject({
      code: 'DGS-1',
      email: null,
      openingHours: null,
      pickupInstructions: null,
    });
  });
  it('blocks a new open branch at the plan limit', async () => {
    openCount(1);
    const err = await expectHttp(createBranch(admin, branchSchema.parse(base)), 409, 'PLAN_LIMIT');
    expect(err.message).toBe('Plan limit reached: 1 branch(es). Ask the platform owner to raise it.');
    expect(prisma.branch.create).not.toHaveBeenCalled();
  });
  it('locks the plan limit before counting, so two saves at once cannot both pass', async () => {
    await createBranch(admin, branchSchema.parse(base));
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(prisma.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(prisma.branch.count.mock.invocationCallOrder[0]);
  });
  it('has no limit when the plan has no branches row', async () => {
    limit(null);
    openCount(5);
    await expect(createBranch(admin, branchSchema.parse(base))).resolves.toEqual({ id: id(1) });
  });
  it('allows adding a closed branch at the limit (closed ones do not count)', async () => {
    openCount(1);
    await expect(createBranch(admin, branchSchema.parse({ ...base, status: 'closed' }))).resolves.toEqual({ id: id(1) });
  });
  it('reports a duplicate code on the code field', async () => {
    prisma.branch.create.mockRejectedValue(p2002);
    const err = await expectHttp(createBranch(admin, branchSchema.parse(base)), 409, 'DUPLICATE');
    expect(err.fields).toEqual({ code: ['Already exists'] });
  });
  it('refuses branch staff', async () => {
    await expectHttp(createBranch(managerA, branchSchema.parse(base)), 403);
  });
});

describe('updateBranch', () => {
  it('refuses branch staff', async () => {
    prisma.branch.findUnique.mockResolvedValue({ id: id(1), status: 'active' });
    await expectHttp(updateBranch(managerA, id(1), { name: 'X' }), 403);
  });
  it('blocks re-opening a closed branch at the limit', async () => {
    prisma.branch.findUnique.mockResolvedValue({ id: id(1), status: 'closed' });
    openCount(1);
    await expectHttp(updateBranch(admin, id(1), { status: 'active' }), 409, 'PLAN_LIMIT');
    expect(prisma.branch.update).not.toHaveBeenCalled();
  });
  it('lets an open branch be edited at the limit', async () => {
    prisma.branch.findUnique.mockResolvedValue({ id: id(1), status: 'active' });
    openCount(1);
    await expect(updateBranch(admin, id(1), { name: 'New' })).resolves.toEqual({ id: id(1) });
  });
  it('clears an optional field when the edit sends null', async () => {
    prisma.branch.findUnique.mockResolvedValue({ id: id(1), status: 'active' });
    await updateBranch(admin, id(1), { email: null });
    expect(prisma.branch.update.mock.calls[0][0].data).toEqual({ email: null });
  });
  it('returns 404 for an unknown branch', async () => {
    prisma.branch.findUnique.mockResolvedValue(null);
    await expectHttp(updateBranch(admin, id(2), { name: 'X' }), 404);
  });
});
