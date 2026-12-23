// The per-day opening hours of a branch. Order slots are built from them (lib/orders/slots.ts).
// A branch with no saved schedule has an empty list.
import type { SessionUser } from '../lib/auth/session';
import { findBranchHours, findHoursBranch, replaceBranchHours } from '../prisma/helper/opening-hours';
import { closingMinutes, toMinutes, type OpeningDay, type OpeningHoursInput } from '../schema/opening-hours';
import { prisma } from '../lib/db';
import { notFound } from './access/shared';
import { assertCanManageBranches } from './branches';

const toTime = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export async function getOpeningHours(branchId: string): Promise<OpeningDay[]> {
  const rows = await findBranchHours(prisma, branchId);
  return rows.map((r) => ({ weekday: r.weekday, closed: r.isClosed, open: toTime(r.openMinute), close: toTime(r.closeMinute) }));
}

/** Replaces the whole week. Only those who may edit branches; a storage location has no opening hours. */
export async function saveOpeningHours(actor: SessionUser, branchId: string, { days }: OpeningHoursInput): Promise<OpeningDay[]> {
  assertCanManageBranches(actor);
  const branch = await findHoursBranch(branchId);
  if (!branch || branch.type === 'storage') throw notFound('Branch');
  await replaceBranchHours(
    branchId,
    days.map((d) => ({ weekday: d.weekday, isClosed: d.closed, openMinute: toMinutes(d.open), closeMinute: closingMinutes(d.close) })),
  );
  return getOpeningHours(branchId);
}
