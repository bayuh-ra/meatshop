import { z } from 'zod';
import { placeOrderSchema } from './orders';

// What a cart needs to be priced: no idempotency key, payment or slot yet. Strict like placeOrderSchema,
// so a price sent by the client is rejected. The endpoint is public, so the number of lines is capped.
export const quoteSchema = placeOrderSchema.pick({ branchId: true, fulfillment: true }).extend({
  deliveryAddress: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable().optional(),
  lines: z.array(placeOrderSchema.shape.lines.element).min(1, 'Your cart is empty').max(100, 'Too many items in one order'),
});

export type QuoteInput = z.infer<typeof quoteSchema>;
