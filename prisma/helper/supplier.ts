// Database queries for suppliers. The service in services/suppliers.ts shapes the data.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';
import { ACTOR_SELECT } from '../../lib/actor-label';

const ROW = {
  id: true,
  code: true,
  name: true,
  terms: true,
  accountNo: true,
  tin: true,
  contactPerson: true,
  phone: true,
  fax: true,
  email: true,
  address: true,
  note: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  createdBy: ACTOR_SELECT,
  updatedBy: ACTOR_SELECT,
} as const;

export function findSuppliers() {
  return prisma.supplier.findMany({ select: ROW, orderBy: [{ code: 'asc' }] });
}

export function findSupplierById(id: string) {
  return prisma.supplier.findUnique({ where: { id }, select: { id: true } });
}

export function insertSupplier(data: Prisma.SupplierUncheckedCreateInput) {
  return prisma.supplier.create({ data, select: { id: true, code: true } });
}

export function updateSupplierRow(id: string, data: Prisma.SupplierUncheckedUpdateInput) {
  return prisma.supplier.update({ where: { id }, data, select: { id: true } });
}
