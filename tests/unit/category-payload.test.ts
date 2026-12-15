import { describe, expect, it } from 'vitest';
import { toUpdateValues } from '../../app/internal/catalog/categories/_components/category-payload';

const base = {
  name: 'Pork',
  parentId: '',
  description: '',
  showInApp: true,
  coldChainRequired: false,
};

describe('toUpdateValues', () => {
  it('top-level sends parentId null', () => {
    const v = toUpdateValues(base);
    expect(v.parentId).toBeNull();
  });
  it('an emptied description is sent as "" (clears it)', () => {
    expect(toUpdateValues({ ...base, description: undefined }).description).toBe('');
  });
});
