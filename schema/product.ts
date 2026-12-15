import { z } from 'zod';
import { PLACEHOLDER_MAX_CENTS, SHOP_CATEGORIES, parsePrice } from '../lib/ibs/plan-import';
import { TAX_CODES } from '../lib/tax-codes';
import { STORAGE_TYPES } from '../types/product';
import { toCountedUnits } from './inventory';
import { grams, productWeightsSchema } from './weight-choices';

const importRowSchema = z.object({
  code: z.string().min(1).max(200),
  name: z.string().max(200),
  price: z.string().max(40),
  unit: z.enum(['kg', 'piece']).nullable(),
  storage: z.enum(STORAGE_TYPES),
  categoryId: z.uuid().nullable(),
  newCategoryName: z.enum(SHOP_CATEGORIES).nullable(),
});
export type ImportRowInput = z.infer<typeof importRowSchema>;

/** The ticked rows of the import screen. Their values are checked by checkRow (lib/ibs/plan-import.ts), as on the screen. */
export const importRowsSchema = z
  .array(importRowSchema)
  .min(1, 'Tick at least one product')
  .max(5000)
  .refine((a) => new Set(a.map((r) => r.code.toLowerCase())).size === a.length, 'Each item once');

export const fileHashSchema = z.string().regex(/^[0-9a-f]{64}$/, 'Preview the file first');

/** Fixed once saved: the code links the product to iBS, and the unit gives stock and prices their meaning. */
const LOCKED_FIELDS = ['sku', 'unit', 'soldByWeight'] as const;
/** A branch's price is changed under `branches`, with the old price, or in Price Lists. */
const PRICE_FIELDS = ['price', 'priceCents'] as const;

const clearable = (max: number) =>
  z.string().trim().max(max).transform((s) => (s === '' ? null : s)).nullable();

/** A selling price in pesos → centavos. ₱1 or less is an iBS placeholder, not a price. */
const price = z.string().transform((v, ctx) => {
  const p = parsePrice(v);
  if ('cents' in p && p.cents > PLACEHOLDER_MAX_CENTS) return p.cents;
  ctx.addIssue({ code: 'custom', message: 'problem' in p ? p.problem : 'Enter a price above ₱1' });
  return z.NEVER;
});
/** A cost in pesos → centavos; blank = not known. */
const cost = z.string().transform((v, ctx) => {
  if (!v.trim()) return null;
  const p = parsePrice(v);
  if ('cents' in p && p.cents > 0) return p.cents;
  ctx.addIssue({ code: 'custom', message: 'problem' in p ? p.problem.replace('Price', 'Cost') : 'Enter a cost above 0, or leave it blank' });
  return z.NEVER;
});
const taxCode = z.enum(TAX_CODES, 'Pick a tax code');
export const MIN_ABOVE_CHOICE = 'A weight choice is below the minimum weight';

const posName = z.string().trim().min(1, 'Enter the receipt name').max(200);

export const updateProductSchema = z
  .looseObject({
    posName: posName.optional(),
    barcode: clearable(60).optional(),
    posTaxCode: taxCode.optional(),
    specialDiscountEligible: z.boolean().optional(),
    isActive: z.boolean().optional(),
    name: z.string().trim().min(1, 'Enter a display name').max(80).optional(),
    description: clearable(1000).optional(),
    size: clearable(40).optional(),
    categoryId: z.uuid().optional(),
    storage: z.enum(STORAGE_TYPES).optional(),
    cutOptionIds: z.array(z.uuid()).max(30).optional(),
    weightChoicesG: productWeightsSchema.optional(),
    minWeightG: grams.nullable().optional(),
    estWeightG: grams.nullable().optional(),
    basePrice: price.optional(),
    costPrice: cost.optional(),
    /** Only the branches and fields that changed. `oldCents` is the price the user saw, so a newer one is never overwritten. */
    branches: z
      .array(z.object({ branchId: z.uuid(), oldCents: z.number().int(), price: price.optional(), restockLevel: z.string().max(20).optional() }))
      .max(200)
      .refine((a) => new Set(a.map((b) => b.branchId)).size === a.length, 'Each branch once')
      .optional(),
  })
  .superRefine((o, ctx) => {
    for (const k of LOCKED_FIELDS) if (k in o) ctx.addIssue({ code: 'custom', message: "This can't be changed after the product is saved", path: [k] });
    for (const k of PRICE_FIELDS) if (k in o) ctx.addIssue({ code: 'custom', message: 'Change prices in Price Lists', path: [k] });
  })
  .transform(({ posName, barcode, posTaxCode, specialDiscountEligible, isActive, name, description, size, categoryId, storage, cutOptionIds, weightChoicesG, minWeightG, estWeightG, basePrice, costPrice, branches }) =>
    Object.fromEntries(
      Object.entries({ posName, barcode, posTaxCode, specialDiscountEligible, isActive, name, description, size, categoryId, storage, cutOptionIds, weightChoicesG, minWeightG, estWeightG, basePrice, costPrice, branches })
        .filter(([, v]) => v !== undefined),
    ) as {
      posName?: string; barcode?: string | null; posTaxCode?: string | null; specialDiscountEligible?: boolean; isActive?: boolean;
      name?: string; description?: string | null; size?: string | null; categoryId?: string; storage?: (typeof STORAGE_TYPES)[number];
      cutOptionIds?: string[]; weightChoicesG?: number[]; minWeightG?: number | null; estWeightG?: number | null;
      basePrice?: number; costPrice?: number | null; branches?: { branchId: string; oldCents: number; price?: number; restockLevel?: string }[];
    },
  )
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');
export type UpdateProductInput = z.output<typeof updateProductSchema>;

/**
 * Add product. The server picks the item code. `price` is the base price in pesos: a branch with no price of its own gets it.
 * Restock levels are typed in the product's unit and come out in base units (grams for kg).
 */
export const createProductSchema = z.object({
  posName,
  name: z.string().trim().min(1, 'Enter a display name').max(80),
  categoryId: z.uuid('Pick a category'),
  storage: z.enum(STORAGE_TYPES, 'Pick storage'),
  unit: z.enum(['kg', 'pack', 'piece'], 'Pick how it is sold'),
  price,
  costPrice: cost.default(null),
  barcode: clearable(60).optional(),
  posTaxCode: taxCode.default('NV'),
  specialDiscountEligible: z.boolean().default(false),
  description: clearable(1000).optional(),
  size: clearable(40).optional(),
  weightChoicesG: productWeightsSchema.default([]),
  minWeightG: grams.nullable().default(null),
  estWeightG: grams.nullable().default(null),
  branches: z
    .array(z.object({
      branchId: z.uuid(),
      price: z.union([z.string().regex(/^\s*$/).transform(() => null), price]).default(null),
      online: z.boolean().default(false),
      restockLevel: z.string().max(20).default(''),
    }))
    .max(200)
    .refine((a) => new Set(a.map((b) => b.branchId)).size === a.length, 'Each branch once')
    .default([]),
}).transform((o, ctx) => {
  if (o.unit !== 'kg') {
    for (const k of ['weightChoicesG', 'minWeightG', 'estWeightG'] as const) {
      const v = o[k];
      if (Array.isArray(v) ? v.length : v !== null) ctx.addIssue({ code: 'custom', message: 'Only for products sold per kilo', path: [k] });
    }
  }
  if (o.minWeightG !== null && o.weightChoicesG.some((g) => g < o.minWeightG!)) ctx.addIssue({ code: 'custom', message: MIN_ABOVE_CHOICE, path: ['minWeightG'] });
  return {
    ...o,
    branches: o.branches.map(({ restockLevel, ...b }, i) => {
      let reorderPoint = 0;
      try {
        if (restockLevel.trim()) reorderPoint = toCountedUnits(o.unit, restockLevel);
      } catch (err) {
        ctx.addIssue({ code: 'custom', message: (err as Error).message, path: ['branches', i, 'restockLevel'] });
      }
      return { ...b, reorderPoint };
    }),
  };
});
export type CreateProductInput = z.output<typeof createProductSchema>;

export const onlineSchema = z.object({ online: z.boolean() });
/** Show or hide many products at one branch. */
export const onlineManySchema = z.object({ ids: z.array(z.uuid()).min(1).max(1000), branchId: z.uuid(), online: z.boolean() });
export const photoOrderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(4) });
