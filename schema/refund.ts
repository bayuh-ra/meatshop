import { z } from 'zod';
import { RefundKind } from '../prisma/generated/enums';

const centsSchema = z.number().int('Enter a whole number of centavos').positive('Enter an amount above zero').max(100_000_000, 'That amount is too large');

const refundLineSchema = z.strictObject({ orderItemId: z.string().uuid('Invalid item'), amountCents: centsSchema });

// A refund staff hand back themselves. The server caps every amount at what is left to refund.
export const refundSchema = z
  .strictObject({
    // One per refund the staff member means to make: a retried save returns the first one.
    idempotencyKey: z.string().uuid('Invalid idempotency key'),
    kind: z.enum(RefundKind),
    items: z.array(refundLineSchema).min(1, 'Choose an item')
      .refine((items) => new Set(items.map((i) => i.orderItemId)).size === items.length, 'An item is listed twice')
      .optional(),
    // Required for a partial refund. For a full one it is only checked: what the staff member saw as left.
    amountCents: centsSchema.optional(),
    reason: z.string().trim().min(1, 'Say why you are refunding').max(500),
    restock: z.boolean(),
  })
  .superRefine((v, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (v.kind === 'full') {
      if (v.items) fail('items', 'A full refund covers everything left, so no items are chosen');
      return;
    }
    if (v.amountCents === undefined) return fail('amountCents', 'Enter the amount to refund');
    if (v.items && v.items.reduce((sum, i) => sum + i.amountCents, 0) !== v.amountCents) fail('amountCents', 'The amount does not match the items');
    if (v.restock && !v.items) fail('restock', 'Choose the items to put back in stock');
  });

export type RefundInput = z.infer<typeof refundSchema>;
