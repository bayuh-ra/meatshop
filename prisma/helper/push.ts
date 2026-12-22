// Web push subscription row access. Endpoint is unique, so re-subscribing the
// same browser upserts in place (and re-homes it to the current user) rather
// than creating a duplicate.
import { prisma } from '../../lib/db';
import type { Prisma } from '../generated/client';

export type PushSubscriptionRow = Prisma.PushSubscriptionGetPayload<{}>;

export async function upsertSubscription(userId: string, sub: { endpoint: string; p256dh: string; auth: string }): Promise<void> {
  await prisma.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: { userId, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
    update: { userId, p256dh: sub.p256dh, auth: sub.auth },
  });
}

// Scope by userId when known (the DELETE route) so one customer can't drop another's
// subscription; the push-send pruner omits it (it already found the row via the user's list).
export async function deleteSubscription(endpoint: string, userId?: string): Promise<void> {
  await prisma.pushSubscription.deleteMany({ where: { endpoint, ...(userId ? { userId } : {}) } });
}

export function listSubscriptions(userId: string): Promise<PushSubscriptionRow[]> {
  return prisma.pushSubscription.findMany({ where: { userId } });
}
