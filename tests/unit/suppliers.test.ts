import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma } = vi.hoisted(() => ({
  prisma: { supplier: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() } },
}));
vi.mock('../../lib/db', () => ({ prisma }));

import { createSupplier, listSuppliers, updateSupplier } from '../../services/suppliers';
import { supplierSchema } from '../../schema/supplier';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';

const actor: SessionUser = {
  id: 'actor',
  email: 'a@x.com',
  userType: 'admin',
  status: 'active',
  roleId: 'r-sa',
  branchId: null,
  roleScope: 'all_branches',
};

beforeEach(() => {
  vi.clearAllMocks();
  prisma.supplier.create.mockResolvedValue({ id: 'x', code: 'SUP-0001' });
  prisma.supplier.update.mockResolvedValue({ id: 'x' });
});

describe('createSupplier', () => {
  it('create sets createdById and updatedById to the actor', async () => {
    await createSupplier(actor, supplierSchema.parse({ name: 'A' }));
    const data = prisma.supplier.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ name: 'A', createdById: 'actor', updatedById: 'actor', fax: null });
    expect(data).not.toHaveProperty('code');
  });
  it('create returns the database code', async () => {
    await expect(createSupplier(actor, supplierSchema.parse({ name: 'A' }))).resolves.toEqual({ id: 'x', code: 'SUP-0001' });
  });
});

describe('updateSupplier', () => {
  it('update sets updatedById only', async () => {
    prisma.supplier.findUnique.mockResolvedValue({ id: 'x' });
    await updateSupplier(actor, 'x', { name: 'B', email: null });
    const data = prisma.supplier.update.mock.calls[0][0].data;
    expect(data).toEqual({ name: 'B', email: null, updatedById: 'actor' });
    expect(data).not.toHaveProperty('createdById');
  });
  it('update of a missing supplier is 404', async () => {
    prisma.supplier.findUnique.mockResolvedValue(null);
    const err = await updateSupplier(actor, 'nope', { name: 'B' }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(404);
    expect(prisma.supplier.update).not.toHaveBeenCalled();
  });
});

describe('listSuppliers', () => {
  it('list maps rows to SupplierRow', async () => {
    const base = { id: 'x', code: 'SUP-0001', name: 'A', status: 'active', terms: null, accountNo: null, tin: null, contactPerson: null, phone: null, fax: null, email: null, address: null, note: null };
    prisma.supplier.findMany.mockResolvedValue([
      { ...base, createdAt: new Date('2026-12-08T01:00:00Z'), updatedAt: new Date('2026-12-08T02:00:00Z'), createdBy: { name: 'Hannah' }, updatedBy: null },
    ]);
    const [row] = await listSuppliers();
    expect(row).toMatchObject({
      createdAt: '2026-12-08T01:00:00.000Z',
      updatedAt: '2026-12-08T02:00:00.000Z',
      createdByName: 'Hannah',
      updatedByName: null,
    });
    expect(row).not.toHaveProperty('createdBy');
  });
});

describe('listSuppliers', () => {
  it('list shows who created and modified as "Role · Name"', async () => {
    prisma.supplier.findMany.mockResolvedValue([
      {
        id: 'x',
        code: 'SUP-0001',
        name: 'A',
        createdAt: new Date('2026-12-09T01:00:00Z'),
        updatedAt: new Date('2026-12-09T02:00:00Z'),
        createdBy: { name: 'Bea', role: { name: 'Super Admin' } },
        updatedBy: { name: 'Lito', role: null },
      },
    ]);
    const [r] = await listSuppliers();
    expect(r).toMatchObject({ createdByName: 'Super Admin · Bea', updatedByName: 'Lito' });
    expect(prisma.supplier.findMany.mock.calls[0][0].select.createdBy).toEqual({ select: { name: true, role: { select: { name: true } } } });
  });
});
