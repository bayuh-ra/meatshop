// Rider ranking by the shop's dispatch rule. Pure, so it runs on fetched rows and in tests.
import type { OrderStatus } from '../../prisma/generated/enums';
import type { RiderStatus } from '../../types/rider';

export const DEFAULT_DISPATCH_RULE = 'Nearest available';
export const DEFAULT_MAX_ACTIVE = 2;

/** Best first. km = distance from the shop, load = active jobs. */
export function rankByRule<T extends { km: number; load: number; rating?: number }>(list: T[], rule: string): T[] {
  return [...list].sort((a, b) => {
    if (rule.startsWith('Nearest')) return a.km - b.km || a.load - b.load;
    if (rule.startsWith('Highest')) return (b.rating ?? 0) - (a.rating ?? 0) || a.load - b.load || a.km - b.km;
    return a.load - b.load || a.km - b.km;
  });
}

type Job = { riderId: string | null; status: OrderStatus };

/** Orders a rider is still busy with. */
export const activeJobs = <T extends Job>(orders: T[], riderId: string): T[] =>
  orders.filter((o) => o.riderId === riderId && (o.status === 'ready' || o.status === 'out_for_delivery'));

/** True when the order's rider can no longer deliver it. A list that has not loaded flags nothing. */
export function riderBlocked(
  riders: { id: string; status: RiderStatus; branchId: string | null }[] | undefined,
  order: { riderId: string | null; branchId: string },
): boolean {
  if (!riders || !order.riderId) return false;
  const rider = riders.find((r) => r.id === order.riderId);
  // Not listed means they have left the branch this user can see.
  return !rider || rider.status === 'suspended' || rider.branchId !== order.branchId;
}

export type RiderCandidate<R> = { rider: R; load: number; km: number; full: boolean };

/**
 * Riders staff may put on an order: same branch, not suspended, not already on it. Online riders come
 * first and riders at the load limit last. Riders send no location yet, so `kmOf` defaults to "at the shop".
 */
export function riderCandidates<R extends { id: string; status: RiderStatus; branchId: string | null }>({ riders, orders, order, rule, max, kmOf = () => 0 }: {
  riders: R[];
  orders: (Job & { id: string })[];
  order: { id: string; branchId: string; riderId: string | null };
  rule: string;
  max: number;
  kmOf?: (rider: R) => number;
}): RiderCandidate<R>[] {
  const rows = riders
    .filter((r) => r.branchId === order.branchId && r.status !== 'suspended' && r.id !== order.riderId)
    .map((rider) => {
      const load = activeJobs(orders, rider.id).filter((o) => o.id !== order.id).length;
      return { rider, load, km: kmOf(rider), full: load >= max };
    });
  const group = (c: RiderCandidate<R>) => (c.full ? 2 : c.rider.status === 'online' ? 0 : 1);
  return rankByRule(rows, rule).sort((a, b) => group(a) - group(b));
}
