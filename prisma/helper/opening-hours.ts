// Branch opening hours and how many seats of an order slot are taken.
import type { Prisma, PrismaClient } from '../generated/client';
import { prisma } from '../../lib/db';

type Db = PrismaClient | Prisma.TransactionClient;

export function findBranchHours(db: Db, branchId: string) {
  return db.branchHours.findMany({ where: { branchId }, select: { weekday: true, openMinute: true, closeMinute: true, isClosed: true }, orderBy: { weekday: 'asc' } });
}

export function findHoursBranch(branchId: string) {
  return prisma.branch.findUnique({ where: { id: branchId }, select: { type: true } });
}

export async function replaceBranchHours(branchId: string, rows: Omit<Prisma.BranchHoursCreateManyInput, 'branchId'>[]): Promise<void> {
  await prisma.$transaction([
    prisma.branchHours.deleteMany({ where: { branchId } }),
    prisma.branchHours.createMany({ data: rows.map((row) => ({ ...row, branchId })) }),
  ]);
}

/** Orders that hold a seat in each slot; a cancelled order gives its seat back. Slots with none are left out. */
export async function countSlotOrders(db: Db, branchId: string, starts: Date[]): Promise<Map<number, number>> {
  const rows = await db.order.groupBy({
    by: ['slotStart'],
    where: { branchId, slotStart: { in: starts }, status: { not: 'cancelled' } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.slotStart!.getTime(), r._count._all]));
}

/** Makes placements into one slot queue up until the transaction ends, so two cannot both take the last seat. */
export function lockSlot(tx: Prisma.TransactionClient, branchId: string, start: Date) {
  return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`slot:${branchId}:${start.toISOString()}`}))`;
}
