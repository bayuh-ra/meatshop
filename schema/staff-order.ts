import { z } from 'zod';
import { placeOrderSchema } from './orders';

/** Staff take orders in person or over the phone; `online` is reserved for the customer checkout. */
export const STAFF_ORDER_CHANNELS = ['phone', 'walk_in'] as const;

// A customer checkout plus who it is for. Strict like placeOrderSchema: no prices from the client.
export const staffOrderSchema = placeOrderSchema.extend({
  customerId: z.string().uuid('Choose a customer'),
  channel: z.enum(STAFF_ORDER_CHANNELS),
});

export type StaffOrderInput = z.infer<typeof staffOrderSchema>;
