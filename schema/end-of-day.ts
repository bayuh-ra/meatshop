import { z } from 'zod';

export const daySummarySchema = z.object({
  branchId: z.uuid().optional(),
  /** A Manila calendar day, 'YYYY-MM-DD'. Today when left out. */
  date: z.iso.date().optional(),
});
