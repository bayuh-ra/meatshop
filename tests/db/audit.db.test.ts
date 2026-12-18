// Audit Log reads against a real Postgres (the Neon "test" branch).
// Everything created here is tagged in `detail` with "ZZ dbtest …" and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { listAuditLogs } from '../../services/audit';

const TAG = `ZZ dbtest ${Date.now()}`;
let actor: SessionUser;
let settingsModuleId: string;
let branchA: string;
let branchB: string;

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true, name: true } });
  actor = { id: u.id, email: u.email, userType: 'super_admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  settingsModuleId = (await prisma.module.findFirstOrThrow({ where: { key: 'settings' }, select: { id: true } })).id;
  const branches = await prisma.branch.findMany({ take: 2, select: { id: true }, orderBy: { createdAt: 'asc' } });
  branchA = branches[0].id;
  branchB = branches[1].id;
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { detail: { startsWith: TAG } } });
  await prisma.$disconnect();
});

describe('audit log reads against a real database', () => {
  it('returns a written entry with the user name, module name and detail', async () => {
    const row = await prisma.auditLog.create({
      data: { userId: actor.id, moduleId: settingsModuleId, action: 'update', entity: 'setting', detail: `${TAG} changed VAT`, oldValues: { v: 12 }, newValues: { v: 10 } },
      select: { id: true },
    });
    const { entries, modules } = await listAuditLogs(actor, { limit: 2000 });
    const found = entries.find((e) => e.id === row.id);
    expect(found).toBeDefined();
    expect(found!.action).toBe('update');
    expect(found!.module).toBe('Settings');
    expect(found!.detail).toBe(`${TAG} changed VAT`);
    expect(found!.oldValues).toEqual({ v: 12 });
    expect(found!.newValues).toEqual({ v: 10 });
    expect(modules).toContain('Settings');
  });

  it('newest first', async () => {
    const older = await prisma.auditLog.create({ data: { action: 'update', entity: 'setting', detail: `${TAG} older` }, select: { id: true } });
    await new Promise((r) => setTimeout(r, 10));
    const newer = await prisma.auditLog.create({ data: { action: 'update', entity: 'setting', detail: `${TAG} newer` }, select: { id: true } });
    const { entries } = await listAuditLogs(actor, { limit: 2000 });
    const iNewer = entries.findIndex((e) => e.id === newer.id);
    const iOlder = entries.findIndex((e) => e.id === older.id);
    expect(iNewer).toBeGreaterThanOrEqual(0);
    expect(iNewer).toBeLessThan(iOlder);
  });

  it('branch staff see only their own branch', async () => {
    const rowA = await prisma.auditLog.create({ data: { action: 'update', entity: 'stock', detail: `${TAG} at A`, branchId: branchA }, select: { id: true } });
    const rowB = await prisma.auditLog.create({ data: { action: 'update', entity: 'stock', detail: `${TAG} at B`, branchId: branchB }, select: { id: true } });
    const staff: SessionUser = { id: actor.id, email: actor.email, userType: 'branch_staff', status: 'active', roleId: actor.roleId, branchId: branchA, roleScope: 'own_branch' };
    const { entries } = await listAuditLogs(staff, { limit: 2000 });
    const ids = entries.map((e) => e.id);
    expect(ids).toContain(rowA.id);
    expect(ids).not.toContain(rowB.id);
  });

  it('caps the number of rows to the limit', async () => {
    const { entries } = await listAuditLogs(actor, { limit: 3 });
    expect(entries.length).toBeLessThanOrEqual(3);
  });
});
