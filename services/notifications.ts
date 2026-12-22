// Customer-scoped notification reads. The actor's own user id is the scope;
// a customer can only ever see or mark their own notifications.
import type { SessionUser } from '../lib/auth/session';
import { notificationListSchema } from '../schema/notifications';
import { listNotificationRows, markAllRead, markRead, unreadCount } from '../prisma/helper/notification';
import type { NotificationRow } from '../prisma/helper/notification';

export function listMyNotifications(actor: SessionUser, input?: unknown): Promise<NotificationRow[]> {
  const { unreadOnly, take } = notificationListSchema.parse(input ?? {});
  return listNotificationRows(actor.id, { unreadOnly, take });
}

export function myUnreadCount(actor: SessionUser): Promise<number> {
  return unreadCount(actor.id);
}

export async function markMyNotificationRead(actor: SessionUser, id: string): Promise<void> {
  await markRead(id, actor.id);
}

export async function markAllMyRead(actor: SessionUser): Promise<void> {
  await markAllRead(actor.id);
}
