import { z } from 'zod';
import { STORAGE_TYPES } from '../types/product';

export const MAP_NEEDS_CATEGORY = "Pick a category and storage, or tick Don't import";

export const NEEDS_CATEGORY_NAME = 'Enter a category name';

export const classMapSchema = z
  .object({
    posClass: z.string().trim().min(1).max(200),
    categoryId: z.uuid().nullable(),
    storage: z.enum(STORAGE_TYPES).nullable(),
    skip: z.boolean(),
    newCategoryName: z.string().trim().max(60, 'Use 60 characters or fewer').optional(),
  })
  .superRefine((m, ctx) => {
    if (m.skip) return;
    if (m.categoryId === null && m.newCategoryName === '') {
      ctx.addIssue({ code: 'custom', message: NEEDS_CATEGORY_NAME, path: ['newCategoryName'] });
      return;
    }
    if (m.storage === null || (m.categoryId === null && !m.newCategoryName)) {
      ctx.addIssue({ code: 'custom', message: MAP_NEEDS_CATEGORY, path: ['categoryId'] });
    }
  });

export const classMapsSchema = z.object({ maps: z.array(classMapSchema).min(1).max(500) });
export type ClassMapsInput = z.infer<typeof classMapsSchema>;

export const fileHashSchema = z.string().regex(/^[0-9a-f]{64}$/, 'Preview the file first');

/** Fields iBS owns; the website edit form must never send them. */
export const IBS_FIELDS = ['sku', 'posName', 'price', 'priceCents', 'unit', 'soldByWeight', 'isActive', 'specialDiscountEligible', 'posTaxCode', 'barcode'] as const;
export const IBS_FIELD_MESSAGE = "This comes from iBS and can't be edited here";

const grams = z.number().int().min(50, 'Use 50 g or more').max(20_000, 'Use 20,000 g or less');
const clearable = (max: number) =>
  z.string().trim().max(max).transform((s) => (s === '' ? null : s)).nullable();

export const updateProductSchema = z
  .looseObject({
    name: z.string().trim().min(1, 'Enter a display name').max(80).optional(),
    description: clearable(1000).optional(),
    size: clearable(40).optional(),
    categoryId: z.uuid().optional(),
    storage: z.enum(STORAGE_TYPES).optional(),
    cutOptionIds: z.array(z.uuid()).max(30).optional(),
    weightChoicesG: z
      .array(grams)
      .max(8, 'Up to 8 weight choices')
      .transform((a) => [...new Set(a)].sort((x, y) => x - y))
      .optional(),
    minWeightG: grams.nullable().optional(),
  })
  .superRefine((o, ctx) => {
    for (const k of IBS_FIELDS) if (k in o) ctx.addIssue({ code: 'custom', message: IBS_FIELD_MESSAGE, path: [k] });
  })
  .transform(({ name, description, size, categoryId, storage, cutOptionIds, weightChoicesG, minWeightG }) =>
    Object.fromEntries(
      Object.entries({ name, description, size, categoryId, storage, cutOptionIds, weightChoicesG, minWeightG }).filter(([, v]) => v !== undefined),
    ) as {
      name?: string; description?: string | null; size?: string | null; categoryId?: string; storage?: (typeof STORAGE_TYPES)[number];
      cutOptionIds?: string[]; weightChoicesG?: number[]; minWeightG?: number | null;
    },
  )
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');
export type UpdateProductInput = z.output<typeof updateProductSchema>;

export const onlineSchema = z.object({ online: z.boolean() });
export const photoOrderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(4) });
