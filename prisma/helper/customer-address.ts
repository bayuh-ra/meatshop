// A customer's address book. Every query is filtered by the owner's customer id.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';

export async function findCustomerIdByUser(userId: string): Promise<string | null> {
  return (await prisma.customer.findUnique({ where: { userId }, select: { id: true } }))?.id ?? null;
}

/** Default first, then oldest first. */
export function findCustomerAddresses(customerId: string) {
  return prisma.address.findMany({ where: { customerId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
}

export function findCustomerAddress(customerId: string, id: string) {
  return prisma.address.findFirst({ where: { id, customerId } });
}

/** Runs `work` alone for this customer, so two requests cannot both decide who is the default. */
function lockingCustomer<T>(customerId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM customers WHERE id = ${customerId}::uuid FOR UPDATE`;
    return work(tx);
  });
}

export type CustomerAddressData = Omit<Prisma.AddressUncheckedCreateInput, 'id' | 'customerId' | 'isDefault'>;

/** The customer's first address becomes the default. */
export function insertCustomerAddress(customerId: string, data: CustomerAddressData) {
  return lockingCustomer(customerId, async (tx) => {
    const isDefault = (await tx.address.count({ where: { customerId, isDefault: true } })) === 0;
    return tx.address.create({ data: { ...data, customerId, isDefault }, select: { id: true } });
  });
}

/** False when the customer has no such address. */
export async function updateCustomerAddressRow(customerId: string, id: string, data: CustomerAddressData): Promise<boolean> {
  return (await prisma.address.updateMany({ where: { id, customerId }, data })).count > 0;
}

/** False when the customer has no such address. */
export function makeDefaultAddress(customerId: string, id: string): Promise<boolean> {
  return lockingCustomer(customerId, async (tx) => {
    if (!(await tx.address.findFirst({ where: { id, customerId }, select: { id: true } }))) return false;
    await tx.address.updateMany({ where: { customerId, id: { not: id } }, data: { isDefault: false } });
    await tx.address.update({ where: { id }, data: { isDefault: true } });
    return true;
  });
}

/** A hard delete; when it was the default, the oldest remaining address takes over. False when the customer has no such address. */
export function deleteCustomerAddressRow(customerId: string, id: string): Promise<boolean> {
  return lockingCustomer(customerId, async (tx) => {
    const row = await tx.address.findFirst({ where: { id, customerId }, select: { isDefault: true } });
    if (!row) return false;
    await tx.address.delete({ where: { id } });
    if (row.isDefault) {
      const next = await tx.address.findFirst({ where: { customerId }, orderBy: { createdAt: 'asc' }, select: { id: true } });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    return true;
  });
}
