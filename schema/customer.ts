import { z } from 'zod';

// Customers can only be suspended or reactivated here (deactivating is not offered).
export const customerStatusSchema = z.object({ status: z.enum(['active', 'suspended']) });

export type CustomerStatusInput = z.infer<typeof customerStatusSchema>;
