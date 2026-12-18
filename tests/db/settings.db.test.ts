// Shop settings read/write against a real Postgres (the Neon "test" branch).
// Writes only the keys listed in KEYS, at global / branchA / branchB, and removes them in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { listSettings, saveSetting, resetBranchSetting } from '../../services/settings';

const KEYS = ['vatRate', 'codLimit', 'minOrder', 'timeoutAction'];
const START = new Date();
let admin: SessionUser;
let staff: SessionUser;
let branchA: string;
let branchB: string;

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  admin = { id: u.id, email: u.email, userType: 'super_admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  const branches = await prisma.branch.findMany({ take: 2, select: { id: true }, orderBy: { createdAt: 'asc' } });
  branchA = branches[0].id;
  branchB = branches[1].id;
  staff = { id: u.id, email: u.email, userType: 'branch_staff', status: 'active', roleId: u.roleId, branchId: branchA, roleScope: 'own_branch' };
});

afterAll(async () => {
  await prisma.setting.deleteMany({ where: { key: { in: KEYS } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'setting', createdAt: { gte: START } } });
  await prisma.$disconnect();
});

describe('settings service against a real database', () => {
  it('saves a global value and reads it back as the effective value', async () => {
    await saveSetting(admin, { key: 'vatRate', value: 15 });
    const view = await listSettings(admin);
    const vat = view.settings.find((s) => s.key === 'vatRate')!;
    expect(vat.global).toBe(15);
    expect(vat.effective).toBe(15);
    expect(vat.managed).toBe(false);
  });

  it('writes an audit row for a change', async () => {
    await saveSetting(admin, { key: 'minOrder', value: 750 });
    const row = await prisma.auditLog.findFirst({
      where: { entity: 'setting', action: 'update', detail: { startsWith: 'Minimum order amount' }, createdAt: { gte: START } },
      orderBy: { createdAt: 'desc' },
    });
    expect(row).not.toBeNull();
    expect(row!.newValues).toEqual({ value: 750 });
  });

  it('a branch override wins for that branch only, and reset makes it inherit again', async () => {
    await saveSetting(admin, { key: 'codLimit', value: 5000 }); // global
    await saveSetting(admin, { key: 'codLimit', branchId: branchA, value: 999 }); // branch A override

    const atA = await listSettings(admin, branchA);
    const codA = atA.settings.find((s) => s.key === 'codLimit')!;
    expect(codA.branch).toBe(999);
    expect(codA.effective).toBe(999);

    const globalView = await listSettings(admin);
    const codGlobal = globalView.settings.find((s) => s.key === 'codLimit')!;
    expect(codGlobal.branch).toBeNull();
    expect(codGlobal.effective).toBe(5000);

    await resetBranchSetting(admin, { key: 'codLimit', branchId: branchA });
    const afterReset = await listSettings(admin, branchA);
    const codReset = afterReset.settings.find((s) => s.key === 'codLimit')!;
    expect(codReset.branch).toBeNull();
    expect(codReset.effective).toBe(5000);
  });

  it('rejects a value that does not match the type', async () => {
    await expect(saveSetting(admin, { key: 'vatRate', value: 'lots' })).rejects.toThrow();
    await expect(saveSetting(admin, { key: 'timeoutAction', value: 'Explode' })).rejects.toThrow();
  });

  it('refuses to change a managed setting here', async () => {
    await expect(saveSetting(admin, { key: 'receivingApprovalAbove', value: 5 })).rejects.toThrow();
  });

  it('branch staff may change their own branch but not the global default or another branch', async () => {
    await expect(saveSetting(staff, { key: 'minOrder', value: 100 })).rejects.toThrow(); // global
    await expect(saveSetting(staff, { key: 'minOrder', branchId: branchB, value: 100 })).rejects.toThrow(); // other branch
    await expect(saveSetting(staff, { key: 'minOrder', branchId: branchA, value: 100 })).resolves.toBeDefined(); // own branch
  });
});
