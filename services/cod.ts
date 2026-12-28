// COD remittance and rider payout statements. The route's requirePermission gates the action; this file
// keeps branch staff to their own branch.
//
// Ruling: an order's COD cash is settled when Order.codRemittanceId is set. The column already exists,
// so there is no migration and no CodRemittance status.
// Ruling: a remittance must equal the cash on the orders it covers. Settling an order is all or nothing,
// so a short handover is recorded by leaving orders out, and they stay unsettled.
import type { SessionUser } from '../lib/auth/session';
import { RIDER_PAY, riderPayCents, tripKm } from '../lib/delivery/pay';
import { prisma } from '../lib/db';
import { HttpError } from '../lib/http';
import { addDays, manilaDayRange, manilaToday } from '../lib/manila-date';
import { branchWhere, canAccessBranch } from '../lib/rbac/branch';
import {
  findPayoutTrips, findReceivedRemittances, findRidersModuleId, findUnrecordedCod, findUnremittedCash, insertRemittance, lockOrders,
} from '../prisma/helper/cod';
import { findRiderById } from '../prisma/helper/rider';
import { codRemittanceSchema, type CodRemittanceInput, type PayoutWeek } from '../schema/cod';
import type { CodHolder, CodOrder, CodOverview, CodUnrecorded, PayoutRow, PayoutStatement } from '../types/cod';
import { invalid, notFound } from './access/shared';

/** Another branch's rider looks the same as a missing one. */
async function ownBranchRider(actor: SessionUser, riderId: string) {
  const rider = await findRiderById(riderId);
  if (!rider || !rider.user.branchId || !canAccessBranch(actor, rider.user.branchId)) throw notFound('Rider');
  return rider;
}

export async function listRiderCod(actor: SessionUser, riderId: string): Promise<CodOrder[]> {
  await ownBranchRider(actor, riderId);
  const rows = await findUnremittedCash({ riderId, branchId: branchWhere(actor).branchId });
  return rows.map((r) => ({ orderId: r.orderId, number: r.order.number, cashCents: r.cashCollectedCents!, deliveredAt: r.deliveredAt.toISOString() }));
}

/** The screen shows at most this many; older ones drop off the end. */
const UNRECORDED_LIMIT = 100;

/** Delivered COD orders with no cash on record, for one rider or (without riderId) all of them. */
export async function listUnrecordedCod(actor: SessionUser, riderId?: string): Promise<CodUnrecorded[]> {
  if (riderId) await ownBranchRider(actor, riderId);
  const rows = await findUnrecordedCod({ riderId, branchId: branchWhere(actor).branchId }, UNRECORDED_LIMIT);
  return rows.map(({ id, rider, completedAt, ...o }) => ({
    ...o,
    orderId: id,
    riderName: rider?.user.name ?? null,
    deliveredAt: completedAt?.toISOString() ?? null,
  }));
}

/** Who is holding cash, what was handed over today, and which deliveries have no cash on record. */
export async function getCodOverview(actor: SessionUser): Promise<CodOverview> {
  const { branchId } = branchWhere(actor);
  const today = manilaToday();
  const [cash, received, unrecorded] = await Promise.all([
    findUnremittedCash({ branchId }),
    findReceivedRemittances(manilaDayRange(today, today), branchId),
    listUnrecordedCod(actor),
  ]);
  const holders = new Map<string, CodHolder>();
  for (const c of cash) {
    const since = c.deliveredAt.toISOString();
    const h = holders.get(c.riderId) ?? { riderId: c.riderId, heldCents: 0, orderCount: 0, since };
    // Rows come newest first, so the last one seen is the oldest.
    holders.set(c.riderId, { ...h, heldCents: h.heldCents + c.cashCollectedCents!, orderCount: h.orderCount + 1, since });
  }
  return {
    unrecorded,
    holders: [...holders.values()],
    remittedToday: received.map(({ rider, _count, receivedAt, ...r }) => ({
      ...r,
      riderName: rider.user.name,
      orderCount: _count.orders,
      receivedAt: receivedAt.toISOString(),
    })),
  };
}

/** Receives a rider's cash for the chosen orders and marks each of them settled and paid exactly once. */
export async function createCodRemittance(actor: SessionUser, input: CodRemittanceInput): Promise<{ id: string }> {
  const { riderId, orderIds, amountCents, note } = codRemittanceSchema.parse(input);
  const rider = await ownBranchRider(actor, riderId);
  const moduleId = await findRidersModuleId();

  return prisma.$transaction(async (tx) => {
    // Lock first, then read: a second submit waits here and then finds the orders already settled.
    await lockOrders(tx, orderIds);
    const cash = await findUnremittedCash({ riderId, orderIds }, tx);
    const branchId = cash[0]?.order.branchId;
    if (cash.length !== orderIds.length || !branchId) {
      throw new HttpError(409, 'CONFLICT', 'Some of these orders are already remitted or have no cash from this rider. Reload and try again.');
    }
    if (cash.some((c) => c.order.branchId !== branchId)) throw invalid('orderIds', 'Record one branch at a time');
    if (!canAccessBranch(actor, branchId)) throw notFound('Order');
    if (cash.reduce((t, c) => t + c.cashCollectedCents!, 0) !== amountCents) {
      throw invalid('amountCents', 'The amount must equal the cash on the chosen orders');
    }
    return insertRemittance(
      tx,
      { riderId, branchId, amountCents, receivedById: actor.id, receivedAt: new Date(), note: note ?? null },
      orderIds,
      { moduleId, detail: `COD received from ${rider.user.name}: ${orderIds.length} order(s), PHP ${(amountCents / 100).toFixed(2)}` },
    );
  });
}

/** Monday to Sunday of this or last week, on the Manila calendar. */
export function payoutWeek(week: PayoutWeek): { from: string; to: string } {
  const today = manilaToday();
  const sinceMonday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const from = addDays(today, -sinceMonday - (week === 'last' ? 7 : 0));
  return { from, to: addDays(from, 6) };
}

/** Each rider's pay for the delivered orders between two Manila dates ('YYYY-MM-DD', both included). */
export async function getPayoutStatement(actor: SessionUser, { from, to }: { from: string; to: string }): Promise<PayoutStatement> {
  const range = manilaDayRange(from, to);
  const length = Math.round((range.lt.getTime() - range.gte.getTime()) / 86_400_000);
  const trips = await findPayoutTrips(range, branchWhere(actor).branchId);
  const rows = new Map<string, PayoutRow>();
  for (const t of trips) {
    const riderId = t.riderId!;
    const km = tripKm(t.branch.address, t.deliveryAddress) ?? 0;
    const row = rows.get(riderId) ?? { riderId, trips: 0, km: 0, baseCents: 0, payCents: 0, days: Array<number>(length).fill(0) };
    row.trips += 1;
    row.km = Math.round((row.km + km) * 10) / 10;
    row.baseCents += RIDER_PAY.baseCents;
    row.payCents += riderPayCents(km);
    row.days[Math.floor((t.completedAt!.getTime() - range.gte.getTime()) / 86_400_000)] += 1;
    rows.set(riderId, row);
  }
  return { from, to, riders: [...rows.values()] };
}
