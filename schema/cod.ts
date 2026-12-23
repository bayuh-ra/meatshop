import { z } from 'zod';
import { optionalText } from './text';

// COD remittance and payout statements. Used by the cod-remittances API.

export const codRemittanceSchema = z.object({
  riderId: z.uuid('Choose a rider'),
  orderIds: z
    .array(z.uuid())
    .min(1, 'Choose at least one order')
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, 'An order is listed twice'),
  /** Centavos received; must equal the cash on the chosen orders. */
  amountCents: z.number().int().positive(),
  note: optionalText(200),
});

export const payoutWeekSchema = z.enum(['this', 'last']);

export type CodRemittanceInput = z.input<typeof codRemittanceSchema>;
export type PayoutWeek = z.infer<typeof payoutWeekSchema>;
