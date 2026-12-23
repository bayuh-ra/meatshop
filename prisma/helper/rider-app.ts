// Database access for the rider's own app. Every order query is filtered by the rider's id.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';

const RIDER = {
  id: true,
  vehicle: true,
  plateNo: true,
  phone: true,
  status: true,
  navApp: true,
  user: { select: { name: true, branch: { select: { name: true } } } },
} as const;

export function findRiderByUserId(userId: string) {
  return prisma.rider.findUnique({ where: { userId }, select: RIDER });
}

export function updateRiderSelf(id: string, data: Prisma.RiderUpdateInput) {
  return prisma.rider.update({ where: { id }, data, select: RIDER });
}

// The pickup PIN is deliberately not selected: the rider has to get it from the customer.
const JOB = {
  id: true,
  number: true,
  status: true,
  riderId: true,
  paymentMethod: true,
  paymentStatus: true,
  amountDueCents: true,
  deliveryAddress: true,
  coldChain: true,
  maxDeliveryMins: true,
  completedAt: true,
  customer: { select: { firstName: true, lastName: true, mobile: true } },
  branch: { select: { name: true, address: { select: { streetAddress: true, latitude: true, longitude: true } } } },
  orderItems: {
    select: { id: true, productName: true, cutName: true, quantity: true, soldByWeight: true, estWeightG: true, pickStatus: true },
  },
  // Only what the job screens read: rider offers/answers and status changes.
  orderEvents: {
    where: { type: { in: ['rider', 'status_change'] } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { type: true, toStatus: true, userId: true, note: true, createdAt: true },
  },
} satisfies Prisma.OrderSelect;
export type JobRow = Prisma.OrderGetPayload<{ select: typeof JOB }>;

export function findOpenJobs(riderId: string): Promise<JobRow[]> {
  return prisma.order.findMany({
    where: { riderId, fulfillment: 'delivery', status: { in: ['ready', 'out_for_delivery'] } },
    select: JOB,
    orderBy: { placedAt: 'asc' },
  });
}

export function findJob(id: string, riderId: string, db: Prisma.TransactionClient = prisma): Promise<JobRow | null> {
  return db.order.findFirst({ where: { id, riderId }, select: JOB });
}

export function clearOrderRider(tx: Prisma.TransactionClient, id: string) {
  return tx.order.update({ where: { id }, data: { riderId: null }, select: { id: true } });
}

export function addRiderEvent(tx: Prisma.TransactionClient, orderId: string, userId: string, note: string) {
  return tx.orderEvent.create({ data: { orderId, type: 'rider', userId, note }, select: { id: true } });
}

export function findPickupPin(id: string) {
  return prisma.order.findUniqueOrThrow({ where: { id }, select: { pickupPin: true } });
}

export function insertProof(tx: Prisma.TransactionClient, data: Prisma.ProofOfDeliveryUncheckedCreateInput) {
  return tx.proofOfDelivery.create({ data, select: { orderId: true } });
}

/** True when a saved proof of delivery points at this stored image. */
export async function isProofImageUsed(key: string): Promise<boolean> {
  return (await prisma.proofOfDelivery.count({ where: { OR: [{ photoKey: key }, { signatureKey: key }] } })) > 0;
}

/** Delivered trips since a date, newest first. */
export function findDeliveredTrips(riderId: string, since: Date): Promise<JobRow[]> {
  return prisma.order.findMany({
    where: { riderId, status: 'delivered', completedAt: { gte: since } },
    select: JOB,
    orderBy: { completedAt: 'desc' },
  });
}

/** Cash collected on delivery that no remittance has settled yet. */
export function findUnremittedCash(riderId: string) {
  return prisma.proofOfDelivery.findMany({
    where: { riderId, cashCollectedCents: { gt: 0 }, order: { codRemittanceId: null } },
    select: { orderId: true, cashCollectedCents: true, deliveredAt: true, order: { select: { number: true } } },
    orderBy: { deliveredAt: 'desc' },
  });
}

export function findRemittances(riderId: string, since: Date) {
  return prisma.codRemittance.findMany({ where: { riderId, receivedAt: { gte: since } }, select: { amountCents: true, receivedAt: true } });
}
