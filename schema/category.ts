import { z } from 'zod';
import { clearable, optionalText } from './text';

// Category master data. Used by the Categories form (zodResolver) and the categories API (parse).
// `code`, `slug` and `sortOrder` are set by the server and are deliberately not fields here.

/** Lowercase #rrggbb (the database checks the same pattern). */
export const CATEGORY_COLOR = /^#[0-9a-f]{6}$/;
export const categoryColorSchema = z.string().trim().toLowerCase().regex(CATEGORY_COLOR, 'Use a colour like #c8151d');

/** Only keys our upload route makes (lib/storage.ts). */
export const CATEGORY_IMAGE_KEY = /^categories\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
const imageKey = z.string().regex(CATEGORY_IMAGE_KEY, 'Upload the photo again');

const NEEDS_COLOUR = 'Pick a colour';
const NO_SUB_COLOUR = "Subcategories use their parent's colour";

const name = z.string().trim().min(1, 'Required').max(60, 'Use 60 characters or fewer');

export const categorySchema = z
  .object({
    name,
    // "" (the form's "None (top-level)") means top-level.
    parentId: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined))
      .pipe(z.string().uuid('Invalid id').optional()),
    color: categoryColorSchema.optional(),
    description: optionalText(500),
    imageKey: imageKey.optional(),
    showInApp: z.boolean().default(true),
    coldChainRequired: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (!v.parentId && !v.color) ctx.addIssue({ code: 'custom', path: ['color'], message: NEEDS_COLOUR });
    if (v.parentId && v.color) ctx.addIssue({ code: 'custom', path: ['color'], message: NO_SUB_COLOUR });
  });

export const updateCategorySchema = z
  .object({
    name,
    // null or "" = make it top-level.
    parentId: z
      .string()
      .trim()
      .nullable()
      .transform((v) => (v ? v : null))
      .pipe(z.string().uuid('Invalid id').nullable()),
    color: categoryColorSchema.nullable(),
    description: clearable(500),
    // null = remove the photo.
    imageKey: imageKey.nullable(),
    showInApp: z.boolean(),
    coldChainRequired: z.boolean(),
  })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' })
  // The full parent/colour rule needs the stored row; the service checks it. Here: only a pair sent together.
  .superRefine((v, ctx) => {
    if (v.parentId && v.color) ctx.addIssue({ code: 'custom', path: ['color'], message: NO_SUB_COLOUR });
  });

export const moveCategorySchema = z.object({ direction: z.enum(['up', 'down']) });

export type CategoryInput = z.infer<typeof categorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type MoveDirection = z.infer<typeof moveCategorySchema>['direction'];
