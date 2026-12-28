import { z } from 'zod';

// The six digits the customer shows at the counter. The server compares them with the order's own.
export const collectSchema = z.strictObject({
  pin: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit pickup PIN'),
});

export type CollectInput = z.infer<typeof collectSchema>;
