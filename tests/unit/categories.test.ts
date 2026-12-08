import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma, h, storage, calls } = vi.hoisted(() => {
  const calls: string[] = [];
  const track =
    <T>(name: string, impl?: (...a: unknown[]) => T) =>
    (...a: unknown[]) => {
      calls.push(name);
      return impl?.(...a);
    };
  return {
    calls,
    prisma: { $transaction: (fn: (tx: unknown) => unknown) => fn('tx') },
    h: {
      findCategories: vi.fn(),
      findCategoryById: vi.fn(),
      findSiblings: vi.fn(),
      findSiblingByName: vi.fn(),
      slugExists: vi.fn(),
      insertCategory: vi.fn(),
      updateCategoryRow: vi.fn(),
      deleteCategoryRow: vi.fn(),
      setSortOrder: vi.fn(),
      lockGroup: vi.fn(),
      lockCategoryRow: vi.fn(),
      track,
    },
    storage: { catalogPhotoUrl: vi.fn((k: string | null) => (k ? `https://cdn/${k}` : null)), deleteCatalogPhoto: vi.fn() },
  };
});
vi.mock('../../lib/db', () => ({ prisma }));
vi.mock('../../prisma/helper/category', () => h);
vi.mock('../../lib/storage', () => storage);

import { createCategory, deleteCategory, listCategories, moveCategory, slugify, updateCategory } from '../../services/categories';
import { categorySchema } from '../../schema/category';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';

const actor: SessionUser = {
  id: 'actor',
  email: 'a@x.com',
  userType: 'admin',
  status: 'active',
  roleId: 'r-sa',
  branchId: null,
  roleScope: 'all_branches',
};
const P = '0196f0a0-0000-7000-8000-00000000000a'; // a top-level parent

const row = (o: Record<string, unknown>) => ({
  id: 'x',
  parentId: null,
  name: 'Pork',
  color: '#c8151d',
  imageKey: null,
  sortOrder: 1,
  _count: { children: 0, productCategories: 0, specialDiscountProgramCategories: 0 },
  ...o,
});
const sibs = (...ids: string[]) => ids.map((id, i) => ({ id, sortOrder: i + 1 }));

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  h.lockGroup.mockImplementation(h.track('lockGroup'));
  h.lockCategoryRow.mockImplementation(h.track('lockCategoryRow'));
  h.findSiblings.mockImplementation(h.track('findSiblings', () => []));
  h.findSiblingByName.mockResolvedValue(null);
  h.slugExists.mockResolvedValue(false);
  h.insertCategory.mockResolvedValue({ id: 'new', code: '0001' });
  h.updateCategoryRow.mockResolvedValue({ id: 'x' });
  h.deleteCategoryRow.mockResolvedValue({ id: 'x' });
  storage.deleteCatalogPhoto.mockResolvedValue(undefined);
});

describe('slugify', () => {
  it('makes a url-safe slug', () => expect(slugify('Pork Belly (Liempo)')).toBe('pork-belly-liempo'));
  it('falls back to "category"', () => expect(slugify('!!!')).toBe('category'));
  it('drops accents', () => expect(slugify('Jamón Ñ')).toBe('jamon-n'));
});

describe('createCategory', () => {
  it('create appends at the end', async () => {
    h.findSiblings.mockImplementation(h.track('findSiblings', () => sibs('a', 'b')));
    await createCategory(actor, categorySchema.parse({ name: 'Chicken', color: '#e0a33a' }));
    expect(h.insertCategory.mock.calls[0][0]).toMatchObject({ sortOrder: 3, parentId: null });
  });
  it('create sets createdById and updatedById and never sends code', async () => {
    await createCategory(actor, categorySchema.parse({ name: 'Pork', color: '#c8151d', showInApp: false }));
    const data = h.insertCategory.mock.calls[0][0];
    expect(data).toMatchObject({ name: 'Pork', slug: 'pork', color: '#c8151d', isActive: false, coldChainRequired: false, createdById: 'actor', updatedById: 'actor' });
    expect(data).not.toHaveProperty('code');
    expect(data).not.toHaveProperty('showInApp');
  });
  it('create returns the database code', async () => {
    await expect(createCategory(actor, categorySchema.parse({ name: 'Pork', color: '#c8151d' }))).resolves.toEqual({ id: 'new', code: '0001' });
  });
  it('slug clash gets -2', async () => {
    h.slugExists.mockImplementation(async (s: string) => s === 'belly');
    h.findCategoryById.mockResolvedValue(row({ id: P }));
    await createCategory(actor, categorySchema.parse({ name: 'Belly', parentId: P }));
    expect(h.insertCategory.mock.calls[0][0].slug).toBe('belly-2');
  });
  it('duplicate sibling name is 409', async () => {
    h.findSiblingByName.mockResolvedValue({ id: 'other' });
    const err = await failure(createCategory(actor, categorySchema.parse({ name: 'pork', color: '#c8151d' })));
    expect(err.status).toBe(409);
    expect(err.code).toBe('DUPLICATE');
    expect(err.message).toBe('A category named pork already exists here');
    expect(err.fields).toEqual({ name: ['A category named pork already exists here'] });
  });
  it('parent must exist and be top-level', async () => {
    h.findCategoryById.mockResolvedValue(row({ id: P, parentId: 'grand' }));
    const err = await failure(createCategory(actor, categorySchema.parse({ name: 'Belly', parentId: P })));
    expect(err.status).toBe(400);
    expect(err.fields).toEqual({ parentId: ['Pick a top-level category'] });
  });
  it('sort writes lock the group first (create)', async () => {
    await createCategory(actor, categorySchema.parse({ name: 'Pork', color: '#c8151d' }));
    expect(h.lockGroup).toHaveBeenCalledWith(null, 'tx');
    expect(calls.indexOf('lockGroup')).toBeLessThan(calls.indexOf('findSiblings'));
  });
});

describe('updateCategory', () => {
  it('update locks the category row before reading it', async () => {
    h.findCategoryById.mockImplementation(h.track('findCategoryById', () => row({})));
    await updateCategory(actor, 'x', { name: 'Pork' });
    expect(calls.indexOf('lockCategoryRow')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('lockCategoryRow')).toBeLessThan(calls.indexOf('findCategoryById'));
  });
  it('update of a missing category is 404', async () => {
    h.findCategoryById.mockResolvedValue(null);
    expect((await failure(updateCategory(actor, 'nope', { name: 'B' }))).status).toBe(404);
  });
  it('update sets updatedById, maps showInApp, never changes slug', async () => {
    h.findCategoryById.mockResolvedValue(row({}));
    await updateCategory(actor, 'x', { name: 'Pork Cuts', showInApp: false, description: null });
    const data = h.updateCategoryRow.mock.calls[0][1];
    expect(data).toEqual({ name: 'Pork Cuts', isActive: false, description: null, updatedById: 'actor' });
  });
  it('rename to own name in new case is allowed', async () => {
    h.findCategoryById.mockResolvedValue(row({ name: 'belly' }));
    h.findSiblingByName.mockResolvedValue({ id: 'x' });
    await expect(updateCategory(actor, 'x', { name: 'Belly' })).resolves.toEqual({ id: 'x' });
  });
  it('rename onto a sibling name is 409', async () => {
    h.findCategoryById.mockResolvedValue(row({}));
    h.findSiblingByName.mockResolvedValue({ id: 'other' });
    expect((await failure(updateCategory(actor, 'x', { name: 'Chicken' }))).status).toBe(409);
  });
  it('category with children cannot become a subcategory', async () => {
    h.findCategoryById.mockImplementation(async (id: string) =>
      id === 'x' ? row({ _count: { children: 2, productCategories: 0, specialDiscountProgramCategories: 0 } }) : row({ id: P }),
    );
    const err = await failure(updateCategory(actor, 'x', { parentId: P }));
    expect(err.status).toBe(400);
    expect(err.fields).toEqual({ parentId: ['Move or delete its subcategories first'] });
  });
  it("a category with cuts can't become a subcategory", async () => {
    h.findCategoryById.mockImplementation(async (id: string) =>
      id === 'x' ? row({ _count: { children: 0, productCategories: 0, specialDiscountProgramCategories: 0, cutOptionCategories: 2 } }) : row({ id: P }),
    );
    const err = await failure(updateCategory(actor, 'x', { parentId: P }));
    expect(err.status).toBe(400);
    expect(err.fields).toEqual({ parentId: ['Cuts are offered on it. Untick it in Cuts first.'] });
    expect(h.updateCategoryRow).not.toHaveBeenCalled();
  });
  it('turning top-level into a subcategory clears its colour', async () => {
    h.findCategoryById.mockImplementation(async (id: string) => (id === 'x' ? row({}) : row({ id: P })));
    await updateCategory(actor, 'x', { parentId: P });
    expect(h.updateCategoryRow.mock.calls[0][1]).toMatchObject({ parentId: P, color: null });
  });
  it('subcategory to top-level without a colour is 400', async () => {
    h.findCategoryById.mockResolvedValue(row({ parentId: P, color: null }));
    const err = await failure(updateCategory(actor, 'x', { parentId: null }));
    expect(err.fields).toEqual({ color: ['Pick a colour'] });
  });
  it('colour on a subcategory is 400', async () => {
    h.findCategoryById.mockResolvedValue(row({ parentId: P, color: null }));
    const err = await failure(updateCategory(actor, 'x', { color: '#1f6f6a' }));
    expect(err.fields).toEqual({ color: ["Subcategories use their parent's colour"] });
  });
  it('parent change appends and closes the old gap', async () => {
    // Old group (top-level): A(1) B(2) C(3); B moves under P, which has 2 children.
    h.findCategoryById.mockImplementation(async (id: string) => (id === 'B' ? row({ id: 'B', sortOrder: 2 }) : row({ id: P })));
    h.findSiblings.mockImplementation(
      h.track('findSiblings', (parentId: unknown) =>
        parentId === P ? sibs('p1', 'p2') : [{ id: 'A', sortOrder: 1 }, { id: 'C', sortOrder: 3 }],
      ),
    );
    await updateCategory(actor, 'B', { parentId: P });
    expect(h.updateCategoryRow.mock.calls[0][1]).toMatchObject({ parentId: P, sortOrder: 3 });
    // Old group without B is A(1) C(3) → C becomes 2.
    expect(h.setSortOrder).toHaveBeenCalledWith('C', 2, 'tx');
    expect(h.setSortOrder).not.toHaveBeenCalledWith('A', expect.anything(), 'tx');
  });
  it('sort writes lock both groups first (parent change)', async () => {
    h.findCategoryById.mockImplementation(async (id: string) => (id === 'x' ? row({}) : row({ id: P })));
    await updateCategory(actor, 'x', { parentId: P });
    expect(h.lockGroup).toHaveBeenCalledWith(null, 'tx');
    expect(h.lockGroup).toHaveBeenCalledWith(P, 'tx');
    expect(calls.lastIndexOf('lockGroup')).toBeLessThan(calls.indexOf('findSiblings'));
  });
  it('rename takes the group lock before the duplicate check', async () => {
    h.findCategoryById.mockResolvedValue(row({ parentId: P, color: null }));
    h.findSiblingByName.mockImplementation(h.track('findSiblingByName', () => null));
    await updateCategory(actor, 'x', { name: 'Belly' });
    expect(h.lockGroup).toHaveBeenCalledWith(P, 'tx');
    expect(calls.indexOf('lockGroup')).toBeLessThan(calls.indexOf('findSiblingByName'));
  });
  it('parent change takes both locks before the duplicate check', async () => {
    h.findCategoryById.mockImplementation(async (id: string) => (id === 'x' ? row({}) : row({ id: P })));
    h.findSiblingByName.mockImplementation(h.track('findSiblingByName', () => null));
    await updateCategory(actor, 'x', { parentId: P });
    expect(calls.filter((c) => c === 'lockGroup')).toHaveLength(2);
    expect(calls.lastIndexOf('lockGroup')).toBeLessThan(calls.indexOf('findSiblingByName'));
  });
  it('a flag-only edit takes no lock', async () => {
    h.findCategoryById.mockResolvedValue(row({}));
    await updateCategory(actor, 'x', { coldChainRequired: true });
    expect(h.lockGroup).not.toHaveBeenCalled();
  });
  it('replacing the photo deletes the old one after saving', async () => {
    h.findCategoryById.mockResolvedValue(row({ imageKey: 'categories/old.jpg' }));
    await updateCategory(actor, 'x', { imageKey: 'categories/new.jpg' });
    expect(storage.deleteCatalogPhoto).toHaveBeenCalledWith('categories/old.jpg');
  });
  it('a failed photo delete does not fail the save', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    h.findCategoryById.mockResolvedValue(row({ imageKey: 'categories/old.jpg' }));
    storage.deleteCatalogPhoto.mockRejectedValue(new Error('storage down'));
    await expect(updateCategory(actor, 'x', { imageKey: null })).resolves.toEqual({ id: 'x' });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe('moveCategory', () => {
  beforeEach(() => h.findSiblings.mockImplementation(h.track('findSiblings', () => sibs('a', 'b', 'c'))));
  it('move up swaps with the previous', async () => {
    h.findCategoryById.mockResolvedValue(row({ id: 'b', sortOrder: 2 }));
    await moveCategory(actor, 'b', 'up');
    expect(h.setSortOrder).toHaveBeenCalledWith('b', 1, 'tx');
    expect(h.setSortOrder).toHaveBeenCalledWith('a', 2, 'tx');
    expect(h.updateCategoryRow).toHaveBeenCalledWith('b', { updatedById: 'actor' }, 'tx');
  });
  it("first can't move up", async () => {
    h.findCategoryById.mockResolvedValue(row({ id: 'a', sortOrder: 1 }));
    const err = await failure(moveCategory(actor, 'a', 'up'));
    expect(err.status).toBe(400);
    expect(err.code).toBe('CANT_MOVE');
  });
  it("last can't move down", async () => {
    h.findCategoryById.mockResolvedValue(row({ id: 'c', sortOrder: 3 }));
    expect((await failure(moveCategory(actor, 'c', 'down'))).code).toBe('CANT_MOVE');
  });
  it('sort writes lock the group first (move)', async () => {
    h.findCategoryById.mockResolvedValue(row({ id: 'b', sortOrder: 2, parentId: P, color: null }));
    await moveCategory(actor, 'b', 'down');
    expect(h.lockGroup).toHaveBeenCalledWith(P, 'tx');
    expect(calls.indexOf('lockGroup')).toBeLessThan(calls.indexOf('findSiblings'));
  });
});

describe('deleteCategory', () => {
  it('delete closes the gap', async () => {
    h.findCategoryById.mockResolvedValue(row({ id: 'b', sortOrder: 2 }));
    h.findSiblings.mockImplementation(h.track('findSiblings', () => [{ id: 'a', sortOrder: 1 }, { id: 'c', sortOrder: 3 }]));
    await deleteCategory('b');
    expect(h.deleteCategoryRow).toHaveBeenCalledWith('b', 'tx');
    expect(h.setSortOrder).toHaveBeenCalledWith('c', 2, 'tx');
    expect(calls.indexOf('lockGroup')).toBeLessThan(calls.indexOf('findSiblings'));
  });
  it.each([
    [{ children: 3, productCategories: 0, specialDiscountProgramCategories: 0 }, 'Move or delete its 3 subcategories first'],
    [{ children: 0, productCategories: 5, specialDiscountProgramCategories: 0 }, '5 products use this category'],
    [{ children: 0, productCategories: 0, specialDiscountProgramCategories: 2 }, 'It is used by 2 special discount programs'],
  ])('delete blocked while in use (%o)', async (_count, message) => {
    h.findCategoryById.mockResolvedValue(row({ _count }));
    const err = await failure(deleteCategory('x'));
    expect(err.status).toBe(409);
    expect(err.code).toBe('IN_USE');
    expect(err.message).toBe(message);
    expect(h.deleteCategoryRow).not.toHaveBeenCalled();
  });
  it('delete removes the photo', async () => {
    h.findCategoryById.mockResolvedValue(row({ imageKey: 'categories/a.jpg' }));
    await deleteCategory('x');
    expect(storage.deleteCatalogPhoto).toHaveBeenCalledWith('categories/a.jpg');
  });
  it('delete still succeeds when the photo delete fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    h.findCategoryById.mockResolvedValue(row({ imageKey: 'categories/a.jpg' }));
    storage.deleteCatalogPhoto.mockRejectedValue(new Error('storage down'));
    await expect(deleteCategory('x')).resolves.toEqual({ id: 'x' });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
  it('delete of a missing category is 404', async () => {
    h.findCategoryById.mockResolvedValue(null);
    expect((await failure(deleteCategory('nope'))).status).toBe(404);
  });
});

describe('listCategories', () => {
  it('list maps rows to CategoryRow', async () => {
    h.findCategories.mockResolvedValue([
      {
        id: 'x',
        code: '0001',
        name: 'Pork',
        slug: 'pork',
        parentId: null,
        parent: null,
        sortOrder: 1,
        color: '#c8151d',
        description: null,
        imageKey: 'categories/a.jpg',
        isActive: false,
        coldChainRequired: true,
        createdAt: new Date('2026-12-09T01:00:00Z'),
        updatedAt: new Date('2026-12-09T02:00:00Z'),
        createdBy: { name: 'Hannah', role: { name: 'Super Admin' } },
        updatedBy: null,
        _count: { children: 2 },
      },
    ]);
    const [r] = await listCategories();
    expect(r).toEqual({
      id: 'x',
      code: '0001',
      name: 'Pork',
      slug: 'pork',
      parentId: null,
      parentName: null,
      sortOrder: 1,
      color: '#c8151d',
      description: null,
      imageKey: 'categories/a.jpg',
      photoUrl: 'https://cdn/categories/a.jpg',
      showInApp: false,
      coldChainRequired: true,
      childCount: 2,
      createdAt: '2026-12-09T01:00:00.000Z',
      updatedAt: '2026-12-09T02:00:00.000Z',
      createdByName: 'Super Admin · Hannah',
      updatedByName: null,
    });
  });
});
