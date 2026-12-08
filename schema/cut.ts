import { z } from 'zod';
import { CUT_FEE_TYPES } from '../types/cut';
import { clearable, optionalText } from './text';

// Cut & prep options. Used by the Cuts editor (zodResolver) and the cuts API (parse).
// `code` is set by the database and is deliberately not a field here.
// The amount is in pesos here; the service stores centavos (toCents).

export const cutFeeTypeSchema = z.enum(CUT_FEE_TYPES);

const NEEDS_AMOUNT = 'Enter the add-on amount, or choose Free';
const MAX_PESOS = 10_000;
const PREP = 'Use whole minutes from 0 to 240';

/** "" or nothing = 0; "12.50" = 12.5 (the amount box sends text). */
const emptyIsZero = (v: unknown) => (v === '' || v === null || v === undefined ? 0 : typeof v === 'string' ? Number(v) : v);

const fee = z.preprocess(emptyIsZero, z.number({ message: 'Enter a number' }).min(0, 'Enter a number'));
const prepMins = z.preprocess(emptyIsZero, z.number({ message: PREP }).int(PREP).min(0, PREP).max(240, PREP));
const name = z.string().trim().min(1, 'Required').max(60, 'Use 60 characters or fewer');
const categoryIds = z
  .array(z.string().uuid('Invalid id'))
  .min(1, 'Offer it on at least one category')
  .transform((ids) => [...new Set(ids)]);

/** The fee rule: null when fine, else the message. Free never needs an amount. */
export function feeProblem(feeType: string, pesos: number): string | null {
  if (feeType === 'free') return null;
  if (pesos <= 0) return NEEDS_AMOUNT;
  if (pesos > MAX_PESOS) return 'Use ₱10,000 or less';
  if (Math.abs(pesos * 100 - Math.round(pesos * 100)) > 1e-6) return 'Use at most 2 decimals';
  return null;
}

/** Checks the fee rule when type and amount are both known. */
function checkFee(v: { feeType?: string; fee?: number }, ctx: z.RefinementCtx) {
  if (v.feeType === undefined || v.fee === undefined) return;
  const message = feeProblem(v.feeType, v.fee);
  if (message) ctx.addIssue({ code: 'custom', path: ['fee'], message });
}

export const cutSchema = z
  .object({
    name,
    instructions: optionalText(300),
    feeType: cutFeeTypeSchema,
    fee,
    prepMins,
    categoryIds,
    isActive: z.boolean().default(true),
  })
  .superRefine(checkFee);

export const updateCutSchema = z
  .object({
    name,
    instructions: clearable(300),
    feeType: cutFeeTypeSchema,
    fee,
    prepMins,
    categoryIds,
    isActive: z.boolean(),
  })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' })
  // A type or amount sent alone is checked against the stored row in the service.
  .superRefine(checkFee);

/** Pesos → centavos, rounding away float noise (12.5 → 1250, 0.29 → 29). */
export const toCents = (pesos: number) => Math.round(pesos * 100);

export type CutInput = z.infer<typeof cutSchema>;
export type UpdateCutInput = z.infer<typeof updateCutSchema>;
