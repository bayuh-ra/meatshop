// Database access for COD remittances and rider payout statements. services/cod.ts shapes the data.
// An order's cash is "settled" when orders.cod_remittance_id is set.
import { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';

type Filter = { riderId?: string; branchId?: string; orderIds?: string[] };

/**
 * Cash a rider collected on delivery that no remittance has settled yet, newest first.
 * The one definition of "unsettled", used by the admin screen and the rider app. Cash is only on record
 * for deliveries made through the rider app (proof_of_delivery.cash_collected_cents).
 */
export function findUnremittedCash({ riderId, branchId, orderIds }: Filter, db: Prisma.TransactionClient = prisma) {
  return db.proofOfDelivery.findMany({
    where: {
      riderId,
      orderId: orderIds ? { in: orderIds } : undefined,
      cashCollectedCents: { gt: 0 },
      order: { codRemittanceId: null, status: 'delivered', branchId },
    },
    select: { orderId: true, riderId: true, cashCollectedCents: true, deliveredAt: true, order: { select: { number: true, branchId: true } } },
    orderBy: { deliveredAt: 'desc' },
  });
}

export function findRemittances(riderId: string, since: Date) {
  return prisma.codRemittance.findMany({ where: { riderId, receivedAt: { gte: since } }, select: { amountCents: true, receivedAt: true } });
}

/** Remittances received in a window, newest first, for the admin screen. */
export function findReceivedRemittances(range: { gte: Date; lt: Date }, branchId?: string) {
  return prisma.codRemittance.findMany({
    where: { receivedAt: range, branchId },
    select: {
      id: true, riderId: true, amountCents: true, note: true, receivedAt: true,
      rider: { select: { user: { select: { name: true } } } },
      _count: { select: { orders: true } },
    },
    orderBy: { receivedAt: 'desc' },
  });
}

/** Row locks (in id order, so two batches cannot deadlock) held until the remittance is written. */
export async function lockOrders(tx: Prisma.TransactionClient, ids: string[]): Promise<void> {
  const list = Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`));
  await tx.$queryRaw(Prisma.sql`SELECT id FROM orders WHERE id IN (${list}) ORDER BY id FOR UPDATE`);
}

export async function findRidersModuleId(): Promise<string | null> {
  return (await prisma.module.findUnique({ where: { key: 'riders' }, select: { id: true } }))?.id ?? null;
}

/** Writes the remittance, marks its orders settled and paid and audits it, inside the caller's transaction. */
export async function insertRemittance(
  tx: Prisma.TransactionClient,
  data: Prisma.CodRemittanceUncheckedCreateInput,
  orderIds: string[],
  audit: { moduleId: string | null; detail: string },
): Promise<{ id: string }> {
  const { id } = await tx.codRemittance.create({ data, select: { id: true } });
  const { count } = await tx.order.updateMany({ where: { id: { in: orderIds }, codRemittanceId: null }, data: { codRemittanceId: id } });
  // Rolls the remittance back: its amount must never cover an order it did not settle.
  if (count !== orderIds.length) throw new HttpError(409, 'CONFLICT', 'Some of these orders are already remitted. Reload and try again.');
  // The store now has the cash. A status that says more than "not paid" (refunded, say) is left alone.
  await tx.order.updateMany({ where: { id: { in: orderIds }, paymentStatus: { in: ['unpaid', 'partially_paid'] } }, data: { paymentStatus: 'paid' } });
  await tx.auditLog.create({
    data: {
      userId: data.receivedById, branchId: data.branchId, moduleId: audit.moduleId, action: 'create', entity: 'cod_remittance',
      entityId: id, detail: audit.detail, newValues: { riderId: data.riderId, amountCents: data.amountCents, orderIds },
    },
  });
  return { id };
}

/**
 * Delivered COD orders with no proof of delivery, i.e. staff marked them delivered, so nobody recorded the cash.
 * They cannot be remitted; they are listed so the gap can be seen. Newest first.
 */
export function findUnrecordedCod({ riderId, branchId }: { riderId?: string; branchId?: string }, take: number) {
  return prisma.order.findMany({
    where: {
      riderId, branchId, status: 'delivered', paymentMethod: 'cod', paymentStatus: { not: 'paid' }, amountDueCents: { gt: 0 },
      proofOfDelivery: null, codRemittanceId: null,
    },
    select: { id: true, number: true, riderId: true, amountDueCents: true, completedAt: true, rider: { select: { user: { select: { name: true } } } } },
    orderBy: { completedAt: 'desc' },
    take,
  });
}

/** Delivered delivery orders that a rider carried in a window, whoever marked them delivered. */
export function findPayoutTrips(range: { gte: Date; lt: Date }, branchId?: string) {
  return prisma.order.findMany({
    where: { riderId: { not: null }, fulfillment: 'delivery', status: 'delivered', completedAt: range, rider: { user: { branchId } } },
    select: { riderId: true, completedAt: true, deliveryAddress: true, branch: { select: { address: { select: { latitude: true, longitude: true } } } } },
  });
}
