import { describe, expect, it } from 'vitest';
import { toggleCategory, toValues } from '../../app/internal/catalog/cuts/_components/cut-values';
import type { CutRow } from '../../types/cut';

const A = '0196f0a0-0000-7000-8000-00000000000a';
const B = '0196f0a0-0000-7000-8000-00000000000b';

const cut = (categories: CutRow['categories']): CutRow => ({
  id: 'x', code: '0001', name: 'Sliced', instructions: null, feeType: 'per_kg', feeCents: 2000, prepMins: 5, isActive: true,
  categories, createdAt: '', updatedAt: '', createdByName: null, updatedByName: null,
});

describe('cut editor values', () => {
  it('opens with category ids in a fixed order, whatever order the row lists them', () => {
    const v = toValues({ mode: 'edit', cut: cut([{ id: B, name: 'Beef', showInApp: true }, { id: A, name: 'Pork', showInApp: true }]) });
    expect(v.categoryIds).toEqual([A, B]);
  });
  it('untick then re-tick gives back the same list (so Save stays off)', () => {
    const start = [A, B];
    expect(toggleCategory(toggleCategory(start, A), A)).toEqual(start);
  });
  it('ticking keeps the fixed order', () => expect(toggleCategory([B], A)).toEqual([A, B]));
  it('a new cut pre-ticks the selected category', () =>
    expect(toValues({ mode: 'add', categoryId: A }).categoryIds).toEqual([A]));
});
