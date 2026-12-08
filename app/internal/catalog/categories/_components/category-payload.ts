import type { z } from 'zod';
import type { categorySchema, updateCategorySchema } from '@/schema/category';

type Values = z.input<typeof categorySchema>;
type UpdateValues = z.input<typeof updateCategorySchema>;

/**
 * What the Edit form sends. The photo key goes only when the photo field was touched, so a form
 * left open in another tab can't bring back an old (already deleted) photo over a newer one.
 */
export function toUpdateValues(v: Values, dirty: { imageKey?: boolean }): UpdateValues {
  return {
    name: v.name,
    parentId: v.parentId || null,
    // Subcategories have no colour of their own.
    ...(v.parentId ? {} : { color: v.color }),
    // "" clears the description.
    description: v.description ?? '',
    // null removes the photo.
    ...(dirty.imageKey ? { imageKey: v.imageKey ?? null } : {}),
    showInApp: v.showInApp,
    coldChainRequired: v.coldChainRequired,
  };
}
