import { z } from 'zod';
import { PickStatus } from '../prisma/generated/enums';

// What a picker saves: a status per line and, for a weighed line, the weight on the scale. No prices:
// the server recomputes the order's money.
const pickLineSchema = z.strictObject({
  itemId: z.string().uuid('Invalid item'),
  pickStatus: z.enum(PickStatus),
  // Grams for the whole line.
  actualWeightG: z.number().int('Enter the weight in whole grams').positive('Enter a weight above zero').max(1_000_000, 'That weight is too large').optional(),
});

export const pickOrderSchema = z.strictObject({
  items: z.array(pickLineSchema).min(1, 'Nothing to save')
    .refine((items) => new Set(items.map((i) => i.itemId)).size === items.length, 'An item is listed twice'),
});

export type PickOrderInput = z.infer<typeof pickOrderSchema>;
