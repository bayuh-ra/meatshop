import { describe, expect, it } from 'vitest';
import { toUpdateValues } from '../../app/internal/catalog/categories/_components/category-payload';

const base = {
  name: 'Pork',
  parentId: '',
  color: '#c8151d' as const,
  description: '',
  imageKey: 'categories/0196f0a0-0000-7000-8000-000000000002.jpg',
  showInApp: true,
  coldChainRequired: false,
};

describe('toUpdateValues', () => {
  it('leaves imageKey out when the photo was not touched (stale form keeps the live photo)', () => {
    expect(toUpdateValues(base, { imageKey: false })).not.toHaveProperty('imageKey');
  });
  it('sends the new key when the photo was replaced', () => {
    expect(toUpdateValues(base, { imageKey: true }).imageKey).toBe(base.imageKey);
  });
  it('sends null when the photo was removed', () => {
    expect(toUpdateValues({ ...base, imageKey: undefined }, { imageKey: true }).imageKey).toBeNull();
  });
  it('top-level sends parentId null and its colour', () => {
    const v = toUpdateValues(base, {});
    expect(v.parentId).toBeNull();
    expect(v.color).toBe('#c8151d');
  });
  it('subcategory sends no colour', () => {
    expect(toUpdateValues({ ...base, parentId: 'p', color: undefined }, {})).not.toHaveProperty('color');
  });
  it('an emptied description is sent as "" (clears it)', () => {
    expect(toUpdateValues({ ...base, description: undefined }, {}).description).toBe('');
  });
});
