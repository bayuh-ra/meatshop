// The End of Day figures, from real orders. The route's requirePermission gates the read; this file keeps
// branch staff to their own branch. A day is a Manila calendar day.
import type { SessionUser } from '../lib/auth/session';
import { manilaDayRange, manilaToday } from '../lib/manila-date';
import { branchWhere } from '../lib/rbac/branch';
import { findReceivedRemittances, findUnremittedCash } from '../prisma/helper/cod';
import { countPlacedByStatus, sumCounterCash, sumHandedOver, sumRefunds } from '../prisma/helper/end-of-day';
import type { DaySummary } from '../types/end-of-day';

/** `branchId` narrows what an all-branches actor sees; branch staff always get their own branch. */
export async function getDaySummary(actor: SessionUser, filter: { branchId?: string; date?: string } = {}): Promise<DaySummary> {
  const branchId = branchWhere(actor).branchId ?? filter.branchId;
  const date = filter.date ?? manilaToday();
  const range = manilaDayRange(date, date);
  const [placed, sales, counter, refunds, held, received] = await Promise.all([
    countPlacedByStatus(range, branchId),
    sumHandedOver(range, branchId),
    sumCounterCash(range, branchId),
    sumRefunds(range, branchId),
    findUnremittedCash({ branchId }),
    findReceivedRemittances(range, branchId),
  ]);
  return {
    ordersToday: placed.reduce((t, p) => t + p._count._all, 0),
    salesToday: (sales._sum.totalCents ?? 0) - (sales._sum.refundedCents ?? 0),
    codHeld: held.reduce((t, c) => t + c.cashCollectedCents!, 0),
    codRemitted: received.reduce((t, r) => t + r.amountCents, 0),
    counterCash: counter._sum.amountDueCents ?? 0,
    refunds: refunds._sum.amountCents ?? 0,
    countsByStatus: Object.fromEntries(placed.map((p) => [p.status, p._count._all])),
  };
}
