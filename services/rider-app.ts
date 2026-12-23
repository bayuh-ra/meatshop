// The rider's own job flow. The routes call requireRider(); here every read and write is limited to
// orders whose riderId is that rider, and anyone else's order looks missing (404).
// A job is an offer until the rider accepts: the answer is kept as a `rider` order event, which a
// later assignment supersedes.
import { prisma } from '../lib/db';
import type { RiderActor } from '../lib/auth/rider';
import { HttpError } from '../lib/http';
import { haversineKm } from '../lib/orders/delivery-fee';
import { riderPayCents } from '../lib/delivery/pay';
import { lockOrderStatus } from '../prisma/helper/order';
import {
  addRiderEvent, clearOrderRider, findDeliveredTrips, findJob, findOpenJobs, findRemittances, findUnremittedCash,
  updateRiderSelf, type JobRow,
} from '../prisma/helper/rider-app';
import type { LocationInput, RiderMeInput } from '../schema/rider-app';
import type { RiderEarnings, RiderJob, RiderMe } from '../types/rider-app';
import { notFound } from './access/shared';
import { markFailedDelivery, markOutForDelivery } from './orders';

const ACCEPTED = 'Rider accepted';
const DEFAULT_MAX_MINS = 60;

/** True when the latest offer or answer on the order is this rider accepting it. */
function isAccepted(row: JobRow, userId: string): boolean {
  const last = row.orderEvents.filter((e) => e.type === 'rider').at(-1);
  return !!last && last.userId === userId && !!last.note?.startsWith(ACCEPTED);
}

const statusEvent = (row: JobRow, to: string) => row.orderEvents.filter((e) => e.type === 'status_change' && e.toStatus === to).at(-1);

type Address = { line?: string; landmark?: string; lat?: number; lng?: number };
const addressOf = (row: JobRow) => (row.deliveryAddress ?? {}) as Address;

function distance(row: JobRow): number | null {
  const { lat, lng } = addressOf(row);
  const from = row.branch.address;
  if (!from || typeof lat !== 'number' || typeof lng !== 'number') return null;
  return Math.round(haversineKm({ lat: Number(from.latitude), lng: Number(from.longitude) }, { lat, lng }) * 10) / 10;
}

/** Barangay of the drop-off ("Purok 3, Dawis, Digos City" -> "Dawis"). */
function areaOf(line: string): string {
  const parts = line.split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 2] : parts[0] ?? '—';
}

function itemDetail(i: JobRow['orderItems'][number]): string {
  const qty = i.soldByWeight ? `${(i.estWeightG ?? 0) / 1000} kg` : `${i.quantity} pc`;
  return i.cutName ? `${qty} · ${i.cutName.toLowerCase()}` : qty;
}

function toJob(row: JobRow, userId: string): RiderJob {
  const address = addressOf(row);
  const km = distance(row);
  const from = row.branch.address;
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    accepted: row.status !== 'ready' || isAccepted(row, userId),
    customerName: `${row.customer.firstName} ${row.customer.lastName}`.trim(),
    customerPhone: row.customer.mobile,
    addressLine: address.line ?? '',
    landmark: address.landmark ?? null,
    lat: address.lat ?? null,
    lng: address.lng ?? null,
    km,
    branch: {
      name: row.branch.name,
      address: from?.streetAddress ?? null,
      lat: from ? Number(from.latitude) : null,
      lng: from ? Number(from.longitude) : null,
    },
    items: row.orderItems
      .filter((i) => i.pickStatus !== 'removed' && i.pickStatus !== 'out_of_stock')
      .map((i) => ({ id: i.id, name: i.productName, detail: itemDetail(i) })),
    cod: row.paymentMethod === 'cod' && row.paymentStatus !== 'paid',
    amountDueCents: row.amountDueCents,
    payCents: riderPayCents(km ?? 0),
    coldChain: row.coldChain,
    maxDeliveryMins: row.maxDeliveryMins ?? DEFAULT_MAX_MINS,
    outForDeliveryAt: statusEvent(row, 'out_for_delivery')?.createdAt.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    failReason: row.status === 'failed_delivery' ? statusEvent(row, 'failed_delivery')?.note ?? null : null,
  };
}

export async function ownJob({ rider }: RiderActor, id: string): Promise<JobRow> {
  const row = await findJob(id, rider.id);
  if (!row) throw notFound('Order');
  return row;
}

/** Re-checks ownership inside a transition's transaction, after the order row is locked. */
export const stillMine = ({ rider }: RiderActor) => ({ riderId }: { riderId: string | null }) => {
  if (riderId !== rider.id) throw notFound('Order');
};

export async function listMyJobs(me: RiderActor): Promise<RiderJob[]> {
  return (await findOpenJobs(me.rider.id)).map((row) => toJob(row, me.user.id));
}

export async function getMyJob(me: RiderActor, id: string): Promise<RiderJob> {
  return toJob(await ownJob(me, id), me.user.id);
}

/** Answers an offer under the order's row lock. */
async function answerOffer(me: RiderActor, id: string, answer: 'accept' | 'decline'): Promise<void> {
  await ownJob(me, id);
  await prisma.$transaction(async (tx) => {
    const status = await lockOrderStatus(tx, id);
    const row = await findJob(id, me.rider.id, tx);
    if (!row) throw notFound('Order');
    if (status !== 'ready') throw new HttpError(409, 'CONFLICT', 'This job is no longer waiting for an answer');
    const accepted = isAccepted(row, me.user.id);
    if (answer === 'accept') {
      if (!accepted) await addRiderEvent(tx, id, me.user.id, `${ACCEPTED}: ${me.rider.user.name}`);
      return;
    }
    if (accepted) throw new HttpError(409, 'CONFLICT', 'You already accepted this job. Ask dispatch to change it.');
    await clearOrderRider(tx, id);
    await addRiderEvent(tx, id, me.user.id, `Rider declined: ${me.rider.user.name}`);
  });
}

export const acceptJob = (me: RiderActor, id: string) => answerOffer(me, id, 'accept');
export const declineJob = (me: RiderActor, id: string) => answerOffer(me, id, 'decline');

export async function pickupJob(me: RiderActor, id: string): Promise<void> {
  const row = await ownJob(me, id);
  if (row.status !== 'ready' || !isAccepted(row, me.user.id)) {
    throw new HttpError(409, 'CONFLICT', 'Accept the job before picking it up');
  }
  await markOutForDelivery(me.user, id, stillMine(me));
}

export async function failJob(me: RiderActor, id: string, reason: string): Promise<void> {
  await ownJob(me, id);
  await markFailedDelivery(me.user, id, reason, stillMine(me));
}

export function toMe({ rider }: Pick<RiderActor, 'rider'>): RiderMe {
  return {
    id: rider.id,
    name: rider.user.name,
    phone: rider.phone,
    vehicle: rider.vehicle,
    plateNo: rider.plateNo,
    status: rider.status,
    navApp: rider.navApp === 'waze' ? 'waze' : 'google',
    branchName: rider.user.branch?.name ?? null,
  };
}

/** The online toggle and the preferred navigation app. */
export async function updateMe(me: RiderActor, input: RiderMeInput): Promise<RiderMe> {
  if (input.online === false) {
    const busy = (await listMyJobs(me)).some((j) => j.accepted);
    if (busy) throw new HttpError(409, 'CONFLICT', 'Finish your current job before going offline');
  }
  const rider = await updateRiderSelf(me.rider.id, {
    status: input.online === undefined ? undefined : input.online ? 'online' : 'offline',
    navApp: input.navApp,
  });
  return toMe({ rider });
}

/** Last known position only; no track is kept. */
export async function pingLocation(me: RiderActor, { lat, lng }: LocationInput): Promise<void> {
  await updateRiderSelf(me.rider.id, { latitude: lat, longitude: lng, lastSeenAt: new Date() });
}

export async function getEarnings(me: RiderActor): Promise<RiderEarnings> {
  const day = 86_400_000;
  // A day of slack on both windows: the browser groups by its own calendar days.
  const [trips, cash, remittances] = await Promise.all([
    findDeliveredTrips(me.rider.id, new Date(Date.now() - 8 * day)),
    findUnremittedCash(me.rider.id),
    findRemittances(me.rider.id, new Date(Date.now() - 2 * day)),
  ]);
  const cashByOrder = new Map(cash.map((c) => [c.orderId, c.cashCollectedCents ?? 0]));
  return {
    trips: trips.map((row) => {
      const km = distance(row);
      return {
        id: row.id,
        number: row.number,
        area: areaOf(addressOf(row).line ?? ''),
        km,
        payCents: riderPayCents(km ?? 0),
        codCents: cashByOrder.get(row.id) ?? 0,
        deliveredAt: row.completedAt!.toISOString(),
      };
    }),
    codHeldCents: cash.reduce((t, c) => t + (c.cashCollectedCents ?? 0), 0),
    held: cash.map((c) => ({ id: c.orderId, number: c.order.number, cents: c.cashCollectedCents ?? 0, deliveredAt: c.deliveredAt.toISOString() })),
    remittedToday: remittances.map((r) => ({ cents: r.amountCents, receivedAt: r.receivedAt.toISOString() })),
  };
}
