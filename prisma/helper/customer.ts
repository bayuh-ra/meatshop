// Database queries for customers. The service in services/customers.ts shapes the data.
import { prisma } from '../../lib/db';
import { endUserSessions } from './user';

const ROW = {
  id: true,
  userId: true,
  firstName: true,
  lastName: true,
  mobile: true,
  createdAt: true,
  user: { select: { username: true, email: true, emailVerified: true, status: true, suspendedByPlatform: true } },
  wallet: { select: { balanceCents: true } },
  addresses: {
    select: { id: true, label: true, streetAddress: true, barangayName: true, cityName: true, provinceName: true, postalCode: true, isDefault: true },
    orderBy: [{ isDefault: 'desc' as const }, { createdAt: 'asc' as const }],
  },
  _count: { select: { orders: true } },
};

export function findCustomers() {
  return prisma.customer.findMany({ select: ROW, orderBy: [{ createdAt: 'desc' }] });
}

/** Active customers for the staff new-order picker, newest first. */
export function findCustomersForOrder() {
  return prisma.customer.findMany({
    where: { user: { status: 'active' } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      mobile: true,
      addresses: { select: { ...ROW.addresses.select, latitude: true, longitude: true }, orderBy: ROW.addresses.orderBy },
    },
    orderBy: [{ createdAt: 'desc' }],
  });
}

/** One customer's own details, found by their login (user id). */
export function findMyAccount(userId: string) {
  return prisma.customer.findUnique({
    where: { userId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      mobile: true,
      createdAt: true,
      user: { select: { username: true, email: true } },
      addresses: {
        select: { ...ROW.addresses.select, landmark: true, latitude: true, longitude: true },
        orderBy: ROW.addresses.orderBy,
      },
    },
  });
}

export function findCustomerForUpdate(id: string) {
  return prisma.customer.findUnique({
    where: { id },
    select: { id: true, userId: true, user: { select: { status: true, suspendedByPlatform: true } } },
  });
}

/**
 * Changes the account status only if it is still what was checked, ends the sessions when suspending,
 * and writes the audit row, all in one transaction. Returns false when the account changed in between.
 */
export function changeCustomerStatus(
  actorId: string,
  customer: { id: string; userId: string },
  from: 'active' | 'suspended',
  to: 'active' | 'suspended',
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const r = await tx.user.updateMany({
      where: { id: customer.userId, userType: 'customer', status: from, suspendedByPlatform: false },
      data: { status: to },
    });
    if (r.count === 0) return false;
    if (to === 'suspended') await endUserSessions(tx, customer.userId);
    await tx.auditLog.create({
      data: {
        userId: actorId,
        entity: 'customer',
        entityId: customer.id,
        action: to === 'suspended' ? 'suspend' : 'reactivate',
        oldValues: { status: from },
        newValues: { status: to },
      },
    });
    return true;
  });
}
