// Database queries for riders. The service in services/riders.ts shapes the data.
import type { Prisma } from '../generated/client';
import type { UserStatus } from '../generated/enums';
import { prisma } from '../../lib/db';
import { RIDER_ROLE } from '../../constants/routes';

const ROW = {
  id: true,
  userId: true,
  vehicle: true,
  plateNo: true,
  phone: true,
  status: true,
  navApp: true,
  createdAt: true,
  user: {
    select: {
      name: true,
      username: true,
      email: true,
      emailVerified: true,
      status: true,
      suspendedByPlatform: true,
      branchId: true,
      branch: { select: { name: true } },
    },
  },
} as const;

export function findRiders(branchId?: string) {
  return prisma.rider.findMany({
    where: branchId ? { user: { branchId } } : {},
    select: ROW,
    orderBy: [{ user: { name: 'asc' } }],
  });
}

export function findRiderById(id: string) {
  return prisma.rider.findUnique({ where: { id }, select: ROW });
}

export function findRiderIdByUserId(userId: string) {
  return prisma.rider.findUniqueOrThrow({ where: { userId }, select: { id: true } });
}

export function findRiderRole() {
  return prisma.role.findUnique({
    where: { name: RIDER_ROLE },
    select: { id: true, rolePermissions: { select: { permissionId: true } } },
  });
}

type AccountChange = {
  userId: string;
  /** The status the service checked; the write is refused if it changed meanwhile. */
  expected: UserStatus;
  status: UserStatus;
};

/**
 * Writes the rider and, when given, the login account's status in one transaction.
 * Suspending also ends the rider's sessions. Returns false (nothing written) if the account changed.
 */
export function updateRiderRow(id: string, data: Prisma.RiderUncheckedUpdateInput, account?: AccountChange): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    if (account) {
      const { count } = await tx.user.updateMany({
        where: { id: account.userId, status: account.expected, suspendedByPlatform: false },
        data: { status: account.status },
      });
      if (count === 0) return false;
      if (account.status !== 'active') await tx.session.deleteMany({ where: { userId: account.userId } });
    }
    await tx.rider.update({ where: { id }, data, select: { id: true } });
    return true;
  });
}
