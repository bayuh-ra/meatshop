import { z } from 'zod';

/** Query filter for a customer's own notification list. */
export const notificationListSchema = z.strictObject({
  unreadOnly: z.boolean().optional(),
  take: z.number().int().min(1).max(100).default(30),
});
export type NotificationListInput = z.infer<typeof notificationListSchema>;
