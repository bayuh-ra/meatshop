// The times an order can be asked for, built from the branch's opening hours in Asia/Manila: ASAP while it
// is open (or has no schedule yet), and whole-hour slots from an hour ahead up to seven days ahead. `slotCapacity` orders fit in
// each (0 = no limit); ASAP takes a seat in the current hour.
import type { Prisma, PrismaClient } from '../../prisma/generated/client';
import { countSlotOrders, findBranchHours } from '../../prisma/helper/opening-hours';
import { invalid } from '../../services/access/shared';
import { branchRefusal } from '../../services/order-guards';
import { prisma } from '../db';
import { addDays, manilaDayRange } from '../manila-date';
import { effectiveSetting } from '../settings/effective';

export type Slot = { type: 'asap' | 'scheduled'; slotStart: string | null; label: string; remaining: number | null; available: boolean };
export type ChosenSlot = { slotStart: Date; label: string };

type Db = PrismaClient | Prisma.TransactionClient;
type Hours = Awaited<ReturnType<typeof findBranchHours>>;

const HOUR_MS = 60 * 60 * 1000;
const LEAD_MS = HOUR_MS;
const DAYS_AHEAD = 7;

// Manila is UTC+8 with no daylight saving, so shifting the clock gives its date and time as UTC fields.
const inManila = (at: Date) => new Date(at.getTime() + 8 * HOUR_MS);
const dayHours = (hours: Hours, day: string) => hours.find((h) => h.weekday === new Date(`${day}T00:00:00Z`).getUTCDay() && !h.isClosed);
const currentHour = (now: Date) => new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);

function isOpen(hours: Hours, now: Date): boolean {
  const local = inManila(now);
  const today = dayHours(hours, local.toISOString().slice(0, 10));
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  return !!today && minute >= today.openMinute && minute < today.closeMinute;
}

/** ASAP is taken while the branch is open, and also while it has no schedule yet. */
const takesAsap = (hours: Hours, now: Date) => !hours.length || isOpen(hours, now);

/** Every whole-hour slot that lies inside opening hours and can still be booked at `now`. */
function scheduledStarts(hours: Hours, now: Date): Date[] {
  const today = inManila(now).toISOString().slice(0, 10);
  const starts: Date[] = [];
  for (let offset = 0; offset <= DAYS_AHEAD; offset++) {
    const day = addDays(today, offset);
    const open = dayHours(hours, day);
    if (!open) continue;
    const midnight = manilaDayRange(day, day).gte.getTime();
    for (let hour = Math.ceil(open.openMinute / 60); (hour + 1) * 60 <= open.closeMinute; hour++) {
      const start = new Date(midnight + hour * HOUR_MS);
      if (start.getTime() >= now.getTime() + LEAD_MS) starts.push(start);
    }
  }
  return starts;
}

const clock = (hour: number) => `${hour % 12 || 12}:00 ${hour % 24 < 12 ? 'AM' : 'PM'}`;
const DATE = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric' });

/** "Wed, Mar 10, 2:00 PM – 3:00 PM" */
function slotLabel(start: Date): string {
  const hour = inManila(start).getUTCHours();
  return `${DATE.format(start)}, ${clock(hour)} – ${clock(hour + 1)}`;
}

/** The slots a shopper or staff member can pick. Empty when the branch does not take this order or has nothing left to offer. */
export async function listSlots(branchId: string, fulfillment: 'delivery' | 'pickup', now: Date): Promise<Slot[]> {
  if (await branchRefusal(prisma, branchId, fulfillment)) return [];
  const hours = await findBranchHours(prisma, branchId);
  const starts = scheduledStarts(hours, now);
  const asap = takesAsap(hours, now);
  const capacity = Number(await effectiveSetting(prisma, 'slotCapacity', branchId));
  const taken = await countSlotOrders(prisma, branchId, asap ? [currentHour(now), ...starts] : starts);

  const slot = (type: Slot['type'], start: Date): Slot => {
    const remaining = capacity > 0 ? Math.max(capacity - (taken.get(start.getTime()) ?? 0), 0) : null;
    return type === 'asap'
      ? { type, slotStart: null, label: 'ASAP', remaining, available: remaining !== 0 }
      : { type, slotStart: start.toISOString(), label: slotLabel(start), remaining, available: remaining !== 0 };
  };
  return [...(asap ? [slot('asap', currentHour(now))] : []), ...starts.map((start) => slot('scheduled', start))];
}

/**
 * Turns the client's choice (no slotStart = ASAP) into the slot the order takes, refusing one that is not on
 * offer. A branch with no schedule yet still takes ASAP orders, as it did before schedules existed.
 */
export async function resolveSlot(db: Db, branchId: string, slotStart: string | undefined, now: Date): Promise<ChosenSlot> {
  const hours = await findBranchHours(db, branchId);
  if (!slotStart) {
    if (!takesAsap(hours, now)) throw invalid('slot', 'The branch is closed right now. Choose a time');
    return { slotStart: currentHour(now), label: 'ASAP' };
  }
  const wanted = new Date(slotStart);
  if (!scheduledStarts(hours, now).some((s) => s.getTime() === wanted.getTime())) {
    throw invalid('slot', 'That time is no longer available. Choose another');
  }
  return { slotStart: wanted, label: slotLabel(wanted) };
}
