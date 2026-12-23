import { z } from 'zod';

// Delivery zones. The API parses deliveryZoneSchema (money in centavos); the zone form uses
// deliveryZoneFormSchema, where money is typed in pesos and comes out as the API's centavos.

// The database also has `tiers`; it has no rule of its own yet, so it cannot be chosen.
export const FEE_MODELS = ['flat', 'distance'] as const;
const MAX_KM = 999.99; // Decimal(5,2)
const MAX_CENTS = 100_000_000;

const name = z.string().trim().min(1, 'Enter a zone name').max(120);
const km = z.number().min(0, '0 or more').max(MAX_KM, `${MAX_KM} at most`).multipleOf(0.01, 'Use up to 2 decimals');
const cents = z.number().int().min(0, '0 or more').max(MAX_CENTS, 'Too large');
/** A free-above of 0 would make every delivery free, so it means "none". */
const freeAbove = cents.nullable().transform((v) => v || null);
const minutes = z.number().int('Whole minutes').min(1, 'At least 1 minute').max(1440, '1440 at most');

type Shape = {
  fromKm: number;
  radiusKm: number;
  feeModel: (typeof FEE_MODELS)[number] | 'tiers';
  flatFeeCents?: number | null;
  baseFeeCents?: number | null;
  perKmCents?: number | null;
};

/** Rules across fields. Also applied by the service to an edit merged with the saved zone. */
export function zoneIssues(zone: Shape): { field: keyof Shape; message: string }[] {
  const issues: { field: keyof Shape; message: string }[] = [];
  const need = (field: 'flatFeeCents' | 'baseFeeCents' | 'perKmCents') => {
    if (zone[field] == null) issues.push({ field, message: 'Required for this fee type' });
  };
  if (zone.radiusKm <= zone.fromKm) issues.push({ field: 'radiusKm', message: 'To must be more than From' });
  if (zone.feeModel === 'flat') need('flatFeeCents');
  else {
    need('baseFeeCents');
    need('perKmCents');
  }
  return issues;
}

const addIssues = (zone: Shape, ctx: z.RefinementCtx) => {
  for (const { field, message } of zoneIssues(zone)) ctx.addIssue({ code: 'custom', path: [field], message });
};

export const deliveryZoneSchema = z
  .object({
    branchId: z.uuid('Choose a branch'),
    name,
    fromKm: km.default(0),
    radiusKm: km,
    feeModel: z.enum(FEE_MODELS),
    flatFeeCents: cents.nullable().optional(),
    baseFeeCents: cents.nullable().optional(),
    perKmCents: cents.nullable().optional(),
    freeAboveCents: freeAbove.optional(),
    minOrderCents: cents.default(0),
    etaMins: minutes,
    isActive: z.boolean().default(true),
  })
  .superRefine(addIssues);

// A zone never moves to another branch, so branchId is not editable.
export const updateDeliveryZoneSchema = z
  .object({
    name,
    fromKm: km,
    radiusKm: km,
    feeModel: z.enum(FEE_MODELS),
    flatFeeCents: cents.nullable(),
    baseFeeCents: cents.nullable(),
    perKmCents: cents.nullable(),
    freeAboveCents: freeAbove,
    minOrderCents: cents,
    etaMins: minutes,
    isActive: z.boolean(),
  })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' });

export type DeliveryZoneInput = z.infer<typeof deliveryZoneSchema>;
export type UpdateDeliveryZoneInput = z.infer<typeof updateDeliveryZoneSchema>;

// ---- Form (strings as typed; pesos) ----

const DECIMAL = /^\d+(\.\d{1,2})?$/;
const typed = z.string().trim();
const number = (inner: z.ZodNumber) =>
  typed.regex(DECIMAL, 'Enter a number (up to 2 decimals)').transform(Number).pipe(inner);
const toCents = (v: string) => Math.round(Number(v) * 100);
const peso = typed
  .regex(DECIMAL, 'Enter an amount (up to 2 decimals)')
  .transform(toCents)
  .pipe(cents);
/** Empty = not set (null). */
const optionalPeso = typed
  .refine((v) => v === '' || DECIMAL.test(v), 'Enter an amount (up to 2 decimals)')
  .transform((v) => (v === '' ? null : toCents(v)))
  .pipe(cents.nullable());

export const deliveryZoneFormSchema = z
  .object({
    name,
    fromKm: number(km),
    radiusKm: number(km),
    feeModel: z.enum(FEE_MODELS),
    flatFee: optionalPeso,
    baseFee: optionalPeso,
    perKm: optionalPeso,
    minOrder: peso,
    freeAbove: optionalPeso,
    etaMins: number(minutes),
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    const formField = { radiusKm: 'radiusKm', fromKm: 'fromKm', feeModel: 'feeModel', flatFeeCents: 'flatFee', baseFeeCents: 'baseFee', perKmCents: 'perKm' };
    for (const { field, message } of zoneIssues({ ...v, flatFeeCents: v.flatFee, baseFeeCents: v.baseFee, perKmCents: v.perKm })) {
      ctx.addIssue({ code: 'custom', path: [formField[field]], message });
    }
  })
  .transform(({ flatFee, baseFee, perKm, minOrder, freeAbove, ...v }) => ({
    ...v,
    flatFeeCents: flatFee,
    baseFeeCents: baseFee,
    perKmCents: perKm,
    minOrderCents: minOrder,
    freeAboveCents: freeAbove || null,
  }));

export type DeliveryZoneFormValues = z.input<typeof deliveryZoneFormSchema>;
export type DeliveryZoneFormOutput = z.output<typeof deliveryZoneFormSchema>;
