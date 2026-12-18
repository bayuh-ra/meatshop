import { z } from 'zod';
import type { ProductUnit } from '../prisma/generated/enums';
import { ADJUST_REASONS, MOVEMENT_TYPES, TRANSFER_ACTIONS } from '../types/inventory';

/** Largest single quantity staff may type: 10,000 kg or 10,000,000 pieces (fits a Postgres int). */
const MAX_KG = 10_000;
const MAX_COUNT = 10_000_000;

/**
 * A quantity typed by staff → base units. kg: up to 3 decimals → grams ("1.255" → 1255).
 * Pieces, packs and trays: whole numbers only. Throws an Error with a short message staff can read.
 */
export function toBaseUnits(unit: ProductUnit, input: string): number {
  const s = String(input).trim();
  if (unit === 'kg') {
    const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
    if (!m) throw new Error('Enter a quantity in kg');
    if ((m[2] ?? '').length > 3) throw new Error('Use up to 3 decimals (grams)');
    const grams = Number(m[1]) * 1000 + Number((m[2] ?? '').padEnd(3, '0'));
    if (grams <= 0) throw new Error('Enter a quantity above 0');
    if (grams > MAX_KG * 1000) throw new Error(`Use ${MAX_KG.toLocaleString()} kg or less`);
    return grams;
  }
  if (!/^\d+$/.test(s)) throw new Error('Enter a whole number');
  const n = Number(s);
  if (n <= 0) throw new Error('Enter a quantity above 0');
  if (n > MAX_COUNT) throw new Error(`Use ${MAX_COUNT.toLocaleString()} or less`);
  return n;
}

/** Base units → the number staff read and type: grams as kg without trailing zeros ("1.3"), others as is. */
export function fromBaseUnits(unit: ProductUnit, qty: number): string {
  if (unit !== 'kg') return String(qty);
  const sign = qty < 0 ? '-' : '';
  const g = Math.abs(qty);
  const frac = String(g % 1000)
    .padStart(3, '0')
    .replace(/0+$/, '');
  return `${sign}${Math.floor(g / 1000)}${frac ? `.${frac}` : ''}`;
}

const UNIT_WORD: Record<Exclude<ProductUnit, 'kg'>, [string, string]> = {
  piece: ['piece', 'pieces'],
  pack: ['pack', 'packs'],
  tray: ['tray', 'trays'],
};

/** "1.3 kg", "1 piece", "3 pieces". */
export function formatQty(unit: ProductUnit, qty: number): string {
  if (unit === 'kg') return `${fromBaseUnits(unit, qty)} kg`;
  const [one, many] = UNIT_WORD[unit];
  return `${qty} ${Math.abs(qty) === 1 ? one : many}`;
}

/** A quantity typed by staff, before the product's unit is known (the service converts it). */
const typedQty = z
  .string()
  .trim()
  .min(1, 'Enter a quantity')
  .max(20)
  .regex(/^\d+(\.\d+)?$/, 'Enter a number');

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), 'Not a date');

export const adjustSchema = z
  .object({
    branchProductId: z.uuid(),
    direction: z.enum(['add', 'remove']),
    quantity: typedQty,
    reasonType: z.enum(ADJUST_REASONS),
    note: z.string().trim().min(1, 'Enter a note').max(500),
    /** Required when adding: the new stock becomes a batch. */
    expiryDate: isoDate.optional(),
  })
  .superRefine((o, ctx) => {
    if (o.direction === 'add' && !o.expiryDate) ctx.addIssue({ code: 'custom', message: 'Enter the expiry date', path: ['expiryDate'] });
    if (o.direction === 'add' && o.reasonType === 'wastage')
      ctx.addIssue({ code: 'custom', message: 'Wastage can only remove stock', path: ['reasonType'] });
  });
export type AdjustInput = z.infer<typeof adjustSchema>;

export const writeOffSchema = z.object({ branchProductId: z.uuid() });
export type WriteOffInput = z.infer<typeof writeOffSchema>;

export const reorderPointSchema = z.object({
  branchProductId: z.uuid(),
  /** Typed in the product's unit; 0 = no reorder point. */
  reorderPoint: typedQty,
});
export type ReorderPointInput = z.infer<typeof reorderPointSchema>;

export const branchQuerySchema = z.object({ branchId: z.uuid() });
export const batchesQuerySchema = z.object({ branchProductId: z.uuid() });

export const movementsQuerySchema = z
  .object({
    branchId: z.uuid(),
    type: z.enum(MOVEMENT_TYPES).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    /** Product name or code; blank = all. */
    q: z.string().trim().max(100).optional(),
    hideSales: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .optional()
      .transform((v) => v === true || v === 'true'),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: 'Start date is after end date', path: ['from'] });
export type MovementsQuery = z.infer<typeof movementsQuerySchema>;

/** Largest unit cost staff may type: ₱1,000,000 per kg or piece (cents fit a Postgres int). */
const MAX_COST_CENTS = 100_000_000;

/** Pesos typed as text ("280.50") → cents. At most 2 decimals; 0 is allowed. Throws an Error staff can read. */
export function toCents(input: string): number {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(input).trim());
  if (!m) throw new Error('Enter an amount in pesos, up to 2 decimals');
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  if (cents > MAX_COST_CENTS) throw new Error('This amount is too large');
  return cents;
}

const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(max).optional());

export const receiveLineSchema = z.object({
  branchProductId: z.uuid('Pick a product'),
  /** Typed in the product's unit (kg or count); the service converts it. */
  quantity: typedQty,
  /** ₱ per kg for weighed products, ₱ per piece otherwise. */
  unitCost: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, 'Enter an amount in pesos, up to 2 decimals')
    .refine((v) => {
      try {
        toCents(v);
        return true;
      } catch {
        return false;
      }
    }, 'Use ₱1,000,000 or less'),
  expiryDate: isoDate,
  batchCode: optionalText(60),
});

export const receiveSchema = z.object({
  branchId: z.uuid(),
  supplierId: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.uuid({ error: 'Pick a supplier' })),
  receiptNo: z.string().trim().min(1, "Enter the supplier's receipt number").max(60),
  receivedAt: z.iso.datetime({ offset: true, error: 'Enter the date and time received' }),
  note: optionalText(500),
  lines: z.array(receiveLineSchema).min(1, 'Add at least one product').max(100),
});
export type ReceiveInput = z.infer<typeof receiveSchema>;
export type ReceiveLineInput = z.infer<typeof receiveLineSchema>;

// ---- Physical count ----

/** A counted quantity typed by staff → base units. Like toBaseUnits, but 0 is allowed (nothing on the shelf). */
export function toCountedUnits(unit: ProductUnit, input: string): number {
  if (/^0+(\.0+)?$/.test(String(input).trim())) return 0;
  return toBaseUnits(unit, input);
}

/** Most lines one save may send (a branch's whole product list). */
export const MAX_COUNT_LINES = 5000;

export const countLineSchema = z.object({
  branchProductId: z.uuid(),
  /** Typed in the product's unit; blank or null = not counted yet. */
  counted: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), typedQty.nullable()),
  /** Only used when completing: the expiry of a new batch when stock was found and no batch is open. */
  expiryDate: z.preprocess((v) => (v === '' || v === null ? undefined : v), isoDate.optional()),
});
export type CountLineInput = z.infer<typeof countLineSchema>;

export const countLinesSchema = z.object({ lines: z.array(countLineSchema).min(1, 'Nothing to save').max(MAX_COUNT_LINES) });

/** Completing may carry the final counted quantities and expiry dates; they are saved in the same transaction. */
export const completeCountSchema = z.object({ lines: z.array(countLineSchema).max(MAX_COUNT_LINES).optional().default([]) });

export const startCountSchema = branchQuerySchema;

// ---- Transfers ----

export const transferLineSchema = z.object({
  productId: z.uuid('Pick a product'),
  /** Typed in the product's unit (kg or count); the service converts it. */
  quantity: typedQty,
});

/** Send (the sending branch dispatches at once) or request (the receiving branch asks; the sender dispatches). */
export const transferSchema = z
  .object({
    mode: z.enum(['send', 'request']),
    fromBranchId: z.uuid(),
    toBranchId: z.uuid('Pick a branch'),
    note: optionalText(500),
    lines: z.array(transferLineSchema).min(1, 'Add at least one product').max(100),
  })
  .superRefine((o, ctx) => {
    if (o.fromBranchId === o.toBranchId) ctx.addIssue({ code: 'custom', message: 'Pick a different branch', path: ['toBranchId'] });
    const seen = new Set<string>();
    o.lines.forEach((l, i) => {
      if (seen.has(l.productId))
        ctx.addIssue({ code: 'custom', message: 'This product is already on the list', path: ['lines', i, 'productId'] });
      seen.add(l.productId);
    });
  });
export type TransferInput = z.infer<typeof transferSchema>;

export const transferActionSchema = z.object({ action: z.enum(TRANSFER_ACTIONS) });

/** What arrived from a location, one entry per line of the request. quantity as typed; '0' = not sent. */
export const receiveFromLocationSchema = z.object({
  lines: z
    .array(
      z.object({
        lineId: z.uuid(),
        quantity: z.string().trim().min(1, 'Enter the amount received').max(12),
        expiryDate: z.preprocess((v) => (v === '' || v === null ? undefined : v), isoDate.optional()),
        batchCode: optionalText(60),
      }),
    )
    .max(100),
});
export type ReceiveFromLocationInput = z.input<typeof receiveFromLocationSchema>;

/** The approval limit in whole pesos, 0 to 10,000,000. 0 means every delivery waits for approval. */
export const approvalLimitSchema = z.object({
  limit: z
    .string()
    .trim()
    .regex(/^\d{1,8}$/, 'Enter a whole peso amount')
    .transform(Number)
    .refine((n) => n <= 10_000_000, 'Up to ₱10,000,000'),
});
export type ApprovalLimitInput = z.input<typeof approvalLimitSchema>;

/** Why a delivery was rejected: 3 to 200 characters. */
export const rejectReceivingSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(200, 'Up to 200 characters'),
});
export type RejectReceivingInput = z.input<typeof rejectReceivingSchema>;
