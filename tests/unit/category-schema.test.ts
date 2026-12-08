import { describe, expect, it } from 'vitest';
import { categorySchema, moveCategorySchema, updateCategorySchema } from '../../schema/category';

const UUID = '0196f0a0-0000-7000-8000-000000000001';
const KEY = 'categories/0196f0a0-0000-7000-8000-000000000002.jpg';

describe('categorySchema', () => {
  it('requires a name', () => expect(categorySchema.safeParse({ name: '  ', color: '#c8151d' }).success).toBe(false));
  it('rejects a name over 60', () => expect(categorySchema.safeParse({ name: 'x'.repeat(61), color: '#c8151d' }).success).toBe(false));
  it('top-level needs a colour', () => {
    const r = categorySchema.safeParse({ name: 'Pork' });
    expect(r.success).toBe(false);
    expect(r.error?.flatten().fieldErrors.color).toEqual(['Pick a colour']);
  });
  it('subcategory may not have a colour', () => {
    const r = categorySchema.safeParse({ name: 'Belly', parentId: UUID, color: '#c8151d' });
    expect(r.success).toBe(false);
    expect(r.error?.flatten().fieldErrors.color).toEqual(["Subcategories use their parent's colour"]);
  });
  it('subcategory without colour is fine', () => expect(categorySchema.safeParse({ name: 'Belly', parentId: UUID }).success).toBe(true));
  it('treats an empty parentId as top-level', () => expect(categorySchema.parse({ name: 'Pork', color: '#c8151d', parentId: '' }).parentId).toBeUndefined());
  it('defaults showInApp true and coldChainRequired false', () => {
    const v = categorySchema.parse({ name: 'Pork', color: '#c8151d' });
    expect(v.showInApp).toBe(true);
    expect(v.coldChainRequired).toBe(false);
  });
  it('rejects a description over 500', () =>
    expect(categorySchema.safeParse({ name: 'Pork', color: '#c8151d', description: 'x'.repeat(501) }).success).toBe(false));
  it('drops code and sortOrder sent by the client', () => {
    const v = categorySchema.parse({ name: 'Pork', color: '#c8151d', code: '0009', sortOrder: 5 });
    expect('code' in v || 'sortOrder' in v).toBe(false);
  });
  it('rejects an unknown colour', () => expect(categorySchema.safeParse({ name: 'Pork', color: 'pink' }).success).toBe(false));
  it('accepts any #rrggbb colour and stores it lowercase', () =>
    expect(categorySchema.parse({ name: 'Pork', color: ' #C8151D ' }).color).toBe('#c8151d'));
  it.each(['red', '#abc', '#12345g', '#c8151d80', 'c8151d'])('rejects colour %s with a hint', (color) => {
    const r = categorySchema.safeParse({ name: 'Pork', color });
    expect(r.error?.flatten().fieldErrors.color).toEqual(['Use a colour like #c8151d']);
  });
  it('accepts an imageKey made by the upload route', () =>
    expect(categorySchema.safeParse({ name: 'Pork', color: '#c8151d', imageKey: KEY }).success).toBe(true));
  it('rejects an imageKey outside categories/', () =>
    expect(categorySchema.safeParse({ name: 'Pork', color: '#c8151d', imageKey: 'uploads/secret.pdf' }).success).toBe(false));
});

describe('updateCategorySchema', () => {
  it('update turns "" description into null', () => expect(updateCategorySchema.parse({ description: '' }).description).toBeNull());
  it('update rejects an empty body', () => expect(updateCategorySchema.safeParse({}).success).toBe(false));
  it('update accepts null imageKey (remove photo)', () => expect(updateCategorySchema.parse({ imageKey: null }).imageKey).toBeNull());
  it('update accepts parentId null (make top-level) with a colour', () =>
    expect(updateCategorySchema.safeParse({ parentId: null, color: '#1f6f6a' }).success).toBe(true));
  it('update rejects a colour together with a parent', () =>
    expect(updateCategorySchema.safeParse({ parentId: UUID, color: '#1f6f6a' }).success).toBe(false));
  it('update with only a name skips the colour rule', () => expect(updateCategorySchema.safeParse({ name: 'Liempo' }).success).toBe(true));
});

describe('moveCategorySchema', () => {
  it('accepts up and down only', () => {
    expect(moveCategorySchema.safeParse({ direction: 'up' }).success).toBe(true);
    expect(moveCategorySchema.safeParse({ direction: 'left' }).success).toBe(false);
  });
});
