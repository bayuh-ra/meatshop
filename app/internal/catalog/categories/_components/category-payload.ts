import type { z } from 'zod';
import type { categorySchema, updateCategorySchema } from '@/schema/category';

type Values = z.input<typeof categorySchema>;
type UpdateValues = z.input<typeof updateCategorySchema>;

/** What the Edit form sends. */
export function toUpdateValues(v: Values): UpdateValues {
  return {
    name: v.name,
    parentId: v.parentId || null,
    // "" clears the description.
    description: v.description ?? '',
    showInApp: v.showInApp,
    coldChainRequired: v.coldChainRequired,
  };
}
