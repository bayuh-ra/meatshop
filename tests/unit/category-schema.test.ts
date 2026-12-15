import { describe, expect, it } from 'vitest';
import { categorySchema, moveCategorySchema, updateCategorySchema } from '../../schema/category';


describe('categorySchema', () => {
  it('requires a name', () => expect(categorySchema.safeParse({ name: '  ' }).success).toBe(false));
  it('rejects a name over 60', () => expect(categorySchema.safeParse({ name: 'x'.repeat(61) }).success).toBe(false));
  it('treats an empty parentId as top-level', () => expect(categorySchema.parse({ name: 'Pork', parentId: '' }).parentId).toBeUndefined());
  it('defaults showInApp true and coldChainRequired false', () => {
    const v = categorySchema.parse({ name: 'Pork' });
    expect(v.showInApp).toBe(true);
    expect(v.coldChainRequired).toBe(false);
  });
  it('rejects a description over 500', () =>
    expect(categorySchema.safeParse({ name: 'Pork', description: 'x'.repeat(501) }).success).toBe(false));
  it('drops code and sortOrder sent by the client', () => {
    const v = categorySchema.parse({ name: 'Pork', code: '0009', sortOrder: 5 });
    expect('code' in v || 'sortOrder' in v).toBe(false);
  });
  it('drops a photo and a colour sent by an old form', () => {
    const old = { color: '#1a2b3c'.toUpperCase(), imageKey: 'categories/a.jpg' };
    expect(Object.keys(categorySchema.parse({ name: 'Pork', ...old })).sort()).toEqual(['coldChainRequired', 'name', 'showInApp']);
    expect(updateCategorySchema.parse({ name: 'Pork', ...old })).toEqual({ name: 'Pork' });
  });
});

describe('updateCategorySchema', () => {
  it('update turns "" description into null', () => expect(updateCategorySchema.parse({ description: '' }).description).toBeNull());
  it('update rejects an empty body', () => expect(updateCategorySchema.safeParse({}).success).toBe(false));
  it('update accepts parentId null (make top-level)', () =>
    expect(updateCategorySchema.safeParse({ parentId: null }).success).toBe(true));
});

describe('moveCategorySchema', () => {
  it('accepts up and down only', () => {
    expect(moveCategorySchema.safeParse({ direction: 'up' }).success).toBe(true);
    expect(moveCategorySchema.safeParse({ direction: 'left' }).success).toBe(false);
  });
});
