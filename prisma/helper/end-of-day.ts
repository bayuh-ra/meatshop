// Database reads for the End of Day figures. services/end-of-day.ts shapes the data.
import { prisma } from '../../lib/db';

type Range = { gte: Date; lt: Date };

export function countPlacedByStatus(range: Range, branchId?: string) {
  return prisma.order.groupBy({ by: ['status'], where: { branchId, placedAt: range }, _count: { _all: true } });
}

/** Orders handed over in the window. */
export function sumHandedOver(range: Range, branchId?: string) {
  return prisma.order.aggregate({
    where: { branchId, status: { in: ['delivered', 'collected'] }, completedAt: range },
    _sum: { totalCents: true, refundedCents: true },
  });
}

/** Pickups in the window whose payment is taken at the counter. */
export function sumCounterCash(range: Range, branchId?: string) {
  return prisma.order.aggregate({
    where: { branchId, status: 'collected', paymentMethod: { in: ['cod', 'pay_at_pickup'] }, completedAt: range },
    _sum: { amountDueCents: true },
  });
}

export function sumRefunds(range: Range, branchId?: string) {
  return prisma.refund.aggregate({ where: { status: 'completed', createdAt: range, order: { branchId } }, _sum: { amountCents: true } });
}
