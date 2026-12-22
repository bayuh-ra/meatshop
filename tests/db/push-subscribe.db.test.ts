// Push subscription persistence against a real Postgres (Neon "test"): upsert by
// endpoint (no duplicates), list by user, delete by endpoint.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { deleteSubscription, listSubscriptions, upsertSubscription } from '../../prisma/helper/push';

let userId: string;
let otherUserId: string;
const endpoint = `https://push.example/${Date.now()}`;
const endpoint2 = `https://push.example/${Date.now()}-x`;

beforeAll(async () => {
  const users = await prisma.user.findMany({ take: 2, select: { id: true } });
  if (users.length < 2) throw new Error('needs 2 users in the test DB');
  userId = users[0].id;
  otherUserId = users[1].id;
});
afterAll(async () => {
  await prisma.pushSubscription.deleteMany({ where: { endpoint: { in: [endpoint, endpoint2] } } });
});

describe('push subscription persistence', () => {
  it('upserts by endpoint without duplicating, lists, and deletes', async () => {
    await upsertSubscription(userId, { endpoint, p256dh: 'k1', auth: 'a1' });
    await upsertSubscription(userId, { endpoint, p256dh: 'k2', auth: 'a2' }); // same endpoint

    const rows = await prisma.pushSubscription.findMany({ where: { endpoint } });
    expect(rows).toHaveLength(1);
    expect(rows[0].p256dh).toBe('k2');

    expect((await listSubscriptions(userId)).some((s) => s.endpoint === endpoint)).toBe(true);

    await deleteSubscription(endpoint);
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(0);
  });

  it('does not delete another user\'s subscription when scoped by userId', async () => {
    await upsertSubscription(userId, { endpoint: endpoint2, p256dh: 'k', auth: 'a' });
    await deleteSubscription(endpoint2, otherUserId); // cross-user: must be a no-op
    expect(await prisma.pushSubscription.count({ where: { endpoint: endpoint2 } })).toBe(1);
    await deleteSubscription(endpoint2, userId); // owner: removes it
    expect(await prisma.pushSubscription.count({ where: { endpoint: endpoint2 } })).toBe(0);
  });
});
