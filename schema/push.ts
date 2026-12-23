import { z } from 'zod';

/** A browser PushSubscription as the Push API serialises it (endpoint + keys). */
export const pushSubscriptionSchema = z.strictObject({
  endpoint: z.string().url(),
  keys: z.strictObject({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;
