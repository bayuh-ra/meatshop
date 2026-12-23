// Notification row access: create, list, unread count, and user-scoped mark-read.
// Rows belong to a User; every read and mutation is scoped by userId so a
// customer can never see or change another user's notifications.
import { Prisma } from '../generated/client';
import type { Notification } from '../generated/client';
import { prisma } from '../../lib/db';

type Db = typeof prisma | Prisma.TransactionClient;

export type NotificationRow = Notification;

export function createNotification(
  db: Db,
  input: { userId: string; orderId?: string; title: string; body: string },
): Promise<NotificationRow> {
  return db.notification.create({
    data: { userId: input.userId, orderId: input.orderId ?? null, title: input.title, body: input.body },
  });
}

export function listNotificationRows(
  userId: string,
  opts: { unreadOnly?: boolean; take?: number } = {},
): Promise<NotificationRow[]> {
  return prisma.notification.findMany({
    where: { userId, ...(opts.unreadOnly ? { readAt: null } : {}) },
    orderBy: { createdAt: 'desc' },
    take: opts.take ?? 30,
  });
}

export function unreadCount(userId: string): Promise<number> {
  return prisma.notification.count({ where: { userId, readAt: null } });
}

export async function markRead(id: string, userId: string): Promise<void> {
  // Scoped by userId: a cross-user call matches zero rows and changes nothing.
  await prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
}

export async function markAllRead(userId: string): Promise<void> {
  await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
}
