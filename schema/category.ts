import { z } from 'zod';
import { clearable, optionalText } from './text';

// Category master data. Used by the Categories form (zodResolver) and the categories API (parse).
// `code`, `slug` and `sortOrder` are set by the server and are deliberately not fields here.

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
    description: optionalText(500),
    showInApp: z.boolean().default(true),
    coldChainRequired: z.boolean().default(false),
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
    description: clearable(500),
    showInApp: z.boolean(),
    coldChainRequired: z.boolean(),
  })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' });

export const moveCategorySchema = z.object({ direction: z.enum(['up', 'down']) });

export type CategoryInput = z.infer<typeof categorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type MoveDirection = z.infer<typeof moveCategorySchema>['direction'];
