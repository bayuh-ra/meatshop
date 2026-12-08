import type { z } from 'zod';
import type { cutSchema } from '@/schema/cut';
import type { CutRow } from '@/types/cut';

export type CutValues = z.input<typeof cutSchema>;

/** What the editor panel shows: a new cut (optionally pre-ticked on a category) or an existing one. */
export type CutFormTarget = { mode: 'add'; categoryId: string | null } | { mode: 'edit'; cut: CutRow };

// Ticked categories are kept sorted, so the form compares them as a set: re-ticking in another order
// is not a change and Save stays off.
const sorted = (ids: string[]) => [...ids].sort();

/** Ticks or unticks one category. */
export const toggleCategory = (ids: string[], id: string) => sorted(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

export function toValues(target: CutFormTarget): CutValues {
  if (target.mode === 'add') {
    return { name: '', instructions: '', feeType: 'free', fee: '', prepMins: '0', categoryIds: target.categoryId ? [target.categoryId] : [], isActive: true };
  }
  const c = target.cut;
  return {
    name: c.name,
    instructions: c.instructions ?? '',
    feeType: c.feeType,
    fee: c.feeType === 'free' ? '' : String(c.feeCents / 100),
    prepMins: String(c.prepMins),
    categoryIds: sorted(c.categories.map((k) => k.id)),
    isActive: c.isActive,
  };
}
