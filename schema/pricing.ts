import { z } from 'zod';
import { BULK_DIRECTIONS, BULK_MODES, BULK_ROUNDING, type BulkDirection, type BulkMode, type BulkRounding } from '../types/pricing';

export const MIN_PRICE_CENTS = 1;
export const MAX_PRICE_CENTS = 100_000_000;
export const PRICE_RANGE_MESSAGE = 'Use ₱0.01 to ₱1,000,000.00';

/** A price in centavos, ₱0.01 – ₱1,000,000.00. */
export const priceCentsSchema = z.number().int().min(MIN_PRICE_CENTS, PRICE_RANGE_MESSAGE).max(MAX_PRICE_CENTS, PRICE_RANGE_MESSAGE);

/** A price typed in pesos ("250.50" or 250.5), up to 2 decimals → centavos. */
export const pesoPriceSchema = z
  .union([z.string(), z.number()])
  .transform((v, ctx) => {
    const s = String(v).trim();
    if (!/^\d+(\.\d+)?$/.test(s)) {
      ctx.addIssue({ code: 'custom', message: 'Enter a price' });
      return z.NEVER;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(s)) {
      ctx.addIssue({ code: 'custom', message: 'Use up to 2 decimals' });
      return z.NEVER;
    }
    return Math.round(Number(s) * 100);
  })
  .pipe(priceCentsSchema);

const oldCentsSchema = z.number().int().min(0);

export const setPricesSchema = z.object({
  productId: z.uuid(),
  prices: z
    .array(z.object({ branchId: z.uuid(), oldCents: oldCentsSchema, newCents: priceCentsSchema }))
    .min(1)
    .max(100)
    .refine((a) => new Set(a.map((p) => p.branchId)).size === a.length, 'Each branch once'),
});
export type SetPricesInput = z.infer<typeof setPricesSchema>;

export type BulkRule = { direction: BulkDirection; mode: BulkMode; amount: number; round: BulkRounding };

export const bulkInputSchema = z
  .object({
    /** null = all products. A category includes its subcategories. */
    categoryId: z.uuid().nullable(),
    /** null = every branch the user can see. */
    branchId: z.uuid().nullable(),
    direction: z.enum(BULK_DIRECTIONS),
    mode: z.enum(BULK_MODES),
    amount: z.number().positive('Enter an amount above 0').max(1_000_000, 'Too large'),
    round: z.enum(BULK_ROUNDING),
  })
  .superRefine((o, ctx) => {
    if (o.mode === 'percent' && o.direction === 'lower' && o.amount > 100) {
      ctx.addIssue({ code: 'custom', message: 'Lower by 100% or less', path: ['amount'] });
    }
  });
export type BulkInput = z.infer<typeof bulkInputSchema>;

export const bulkApplySchema = z.object({
  lines: z
    .array(z.object({ branchProductId: z.uuid(), oldCents: oldCentsSchema, newCents: priceCentsSchema }))
    .min(1, 'Nothing to save')
    .max(10_000)
    .refine((a) => new Set(a.map((l) => l.branchProductId)).size === a.length, 'Each row once'),
});
export type BulkApplyInput = z.infer<typeof bulkApplySchema>;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), 'Not a date');

export const historyQuerySchema = z
  .object({ from: isoDate, to: isoDate, branchId: z.uuid().optional() })
  .refine((q) => q.from <= q.to, { message: 'Start date is after end date', path: ['from'] });
export type HistoryQuery = z.infer<typeof historyQuerySchema>;

/** Round half up to a whole number, ignoring float noise such as 11054.999999999. */
const roundHalfUp = (x: number) => Math.round(Number(x.toFixed(6)));

/** New price in centavos for a bulk change. May be below 1; the caller flags that as an error. */
export function computeBulkPrice(oldCents: number, rule: BulkRule): number {
  const sign = rule.direction === 'raise' ? 1 : -1;
  const raw = rule.mode === 'percent' ? (oldCents * (100 + sign * rule.amount)) / 100 : oldCents + sign * roundHalfUp(rule.amount * 100);
  const cents = roundHalfUp(raw);
  return rule.round === 'peso' ? roundHalfUp(cents / 100) * 100 : cents;
}
