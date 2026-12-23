// Notification persistence against a real Postgres (Neon "test" branch):
// create, list, unread count, and user-scoped mark-read.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { createNotification, listNotificationRows, markAllRead, markRead, unreadCount } from '../../prisma/helper/notification';

let userA: string;
let userB: string;
const created: string[] = [];

beforeAll(async () => {
  const users = await prisma.user.findMany({ take: 2, select: { id: true } });
  if (users.length < 2) throw new Error('needs 2 users in the test DB');
  userA = users[0].id;
  userB = users[1].id;
});

afterAll(async () => {
  await prisma.notification.deleteMany({ where: { id: { in: created } } });
});

async function track<T extends { id: string }>(r: T): Promise<T> {
  created.push(r.id);
  return r;
}

describe('notification persistence', () => {
  it('creates, lists, counts, and marks read scoped to the user', async () => {
    const n1 = await track(await createNotification(prisma, { userId: userA, title: 'T1', body: 'B1' }));
    expect(n1.readAt).toBeNull();

    const beforeA = await unreadCount(userA);
    expect(beforeA).toBeGreaterThanOrEqual(1);
    expect((await listNotificationRows(userA)).some((n) => n.id === n1.id)).toBe(true);

    // Cross-user mark-read must be a no-op.
    await markRead(n1.id, userB);
    expect(await unreadCount(userA)).toBe(beforeA);

    // Owner mark-read clears it from the unread list.
    await markRead(n1.id, userA);
    expect((await listNotificationRows(userA, { unreadOnly: true })).some((n) => n.id === n1.id)).toBe(false);

    await track(await createNotification(prisma, { userId: userA, title: 'T2', body: 'B2' }));
    await markAllRead(userA);
    expect(await unreadCount(userA)).toBe(0);
  });
});
