import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma, h, rows: br, cat } = vi.hoisted(() => ({
  prisma: { $transaction: (fn: (tx: unknown) => unknown) => fn('tx') },
  h: {
    lockProductImport: vi.fn(), findProductSkus: vi.fn(), findCategoryIds: vi.fn(), findActiveBranchIds: vi.fn(), findProductLimit: vi.fn(),
    countProducts: vi.fn(), insertProducts: vi.fn(), insertProductCategories: vi.fn(), insertImport: vi.fn(), findLastImport: vi.fn(),
  },
  rows: { addBranchRows: vi.fn(), addLocationRows: vi.fn() },
  cat: { findOrCreateTopCategories: vi.fn() },
}));
vi.mock('../../lib/db', () => ({ prisma }));
vi.mock('../../prisma/helper/product', () => h);
vi.mock('../../services/product-rows', async (orig) => ({ ...(await orig<object>()), ...br }));
vi.mock('../../services/categories', () => cat);

import { confirmImport, previewImport } from '../../services/product-import';
import { fileHash } from '../../lib/ibs/parse-items';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import type { ImportRowInput } from '../../schema/product';

const actor: SessionUser = { id: 'actor', email: 'a@x.com', userType: 'admin', status: 'active', roleId: 'r', branchId: null, roleScope: 'all_branches' };
const HEAD = 'xCode\tXname\tClass\tFPrice\tPUOM_ID\tTax\tactive\twithSC\tbarcode\tReorder';
const line = (code: string, cls = 'PORK', price = '290.00', unit = 'Kilo', active = 'True') =>
  [code, `NAME ${code}`, cls, price, unit, 'NV', active, 'False', '', '5'].join('\t');
const file = (...rows: string[]) => ({ name: 'items.csv', bytes: new TextEncoder().encode([HEAD, ...rows].join('\n')) });
const CAT = '0196f0a0-0000-7000-8000-000000000001';
const pick = (code: string, o: Partial<ImportRowInput> = {}): ImportRowInput => ({
  code, name: `Name ${code}`, price: '290.00', unit: 'kg', storage: 'fresh', categoryId: CAT, newCategoryName: null, ...o,
});
const confirm = (f: ReturnType<typeof file>, rows: ImportRowInput[], canCreateCategories = true) => confirmImport(actor, f, fileHash(f.bytes), rows, { canCreateCategories });

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.findProductSkus.mockResolvedValue([]);
  h.findCategoryIds.mockImplementation(async (ids: string[]) => ids);
  h.findActiveBranchIds.mockResolvedValue(['b1', 'b2']);
  h.findProductLimit.mockResolvedValue(null);
  h.countProducts.mockResolvedValue(0);
  h.insertProducts.mockImplementation(async (d: { sku: string }[]) => new Map(d.map((p) => [p.sku, `new-${p.sku}`])));
  h.insertImport.mockResolvedValue({ id: 'imp1' });
  h.findLastImport.mockResolvedValue(null);
});

describe('previewImport', () => {
  it('lists new items with guesses and counts the ones already in the webapp (any case)', async () => {
    h.findProductSkus.mockResolvedValue(['a1']);
    const p = await previewImport(file(line('A1'), line('B1', 'BEEF', '330.00', 'PC')));
    expect(p.alreadyInApp).toBe(1);
    expect(p.rows).toEqual([
      { code: 'B1', posName: 'NAME B1', name: 'Name B1', price: '330.00', unit: 'piece', storage: 'fresh', category: 'Beef', inactiveInIbs: false },
    ]);
    expect(p.fileHash).toHaveLength(64);
  });

  it('keeps a bad price and unit for fixing', async () => {
    const p = await previewImport(file(line('A1', 'PORK', 'abc', 'Box')));
    expect(p.rows[0]).toMatchObject({ price: 'abc', unit: null });
    expect(p.errors).toEqual([]);
  });

  it('works on the real fixture', async () => {
    const bytes = new Uint8Array(readFileSync(join(__dirname, '../fixtures/ibs-items.tsv')));
    const p = await previewImport({ name: 'ibs-items.tsv', bytes });
    expect(p.errors).toEqual([]);
    expect(Object.fromEntries(p.rows.map((r) => [r.code, r.category]))).toMatchObject({
      'Item-00017': null, 'Item-00018': null, 'Item-00020': 'Chicken', 'Item-00027': 'Rice', 'Item-00063': 'Processed', KCP: 'Processed', 'Item-00125': 'Beef', 'Item-00143': 'Pork',
    });
  });
});

describe('confirmImport', () => {
  it('refuses a different file', async () => {
    const err = await failure(confirmImport(actor, file(line('A1')), 'a'.repeat(64), [pick('A1')], { canCreateCategories: true }));
    expect([err.status, err.code]).toEqual([409, 'FILE_CHANGED']);
  });

  it('saves the edited name, price, UOM and storage; the rest comes from the file', async () => {
    await confirm(file(line('A1')), [pick('A1', { name: ' Pork Ribs ', price: '310.5', unit: 'piece', storage: 'frozen' })]);
    expect(h.insertProducts).toHaveBeenCalledWith([expect.objectContaining({
      sku: 'A1', name: 'Pork Ribs', posName: 'NAME A1', posTaxCode: 'NV', unit: 'piece', soldByWeight: false, storage: 'frozen', isActive: true,
      createdById: 'actor', updatedById: 'actor', lastImportedAt: expect.any(Date),
    })], 'tx');
    expect(h.insertProductCategories).toHaveBeenCalledWith([{ productId: 'new-A1', categoryId: CAT }], 'tx');
    expect(br.addBranchRows).toHaveBeenCalledWith([
      { productId: 'new-A1', branchId: 'b1', priceCents: 31050, reorderPoint: 5 },
      { productId: 'new-A1', branchId: 'b2', priceCents: 31050, reorderPoint: 5 },
    ], 'actor', 'tx');
    expect(br.addLocationRows).toHaveBeenCalledWith(['new-A1'], 'actor', 'tx');
  });

  it('reports what also has to change in iBS', async () => {
    const r = await confirm(file(line('A1'), line('A2'), line('A3', 'PORK', 'abc', 'Box')), [pick('A1', { price: '300', unit: 'piece' }), pick('A2'), pick('A3')]);
    expect(r.changeInIbs).toEqual([
      { code: 'A1', posName: 'NAME A1', price: '₱300.00', unit: 'PC' },
      { code: 'A3', posName: 'NAME A3', price: '₱290.00', unit: 'Kilo' },
    ]);
  });

  it('imports ₱1 and iBS-inactive items as inactive, without a category', async () => {
    const r = await confirm(file(line('A1', 'LAMAS', '1.00'), line('A2', 'PORK', '290.00', 'Kilo', 'False')), [pick('A1', { price: '1.00', categoryId: null }), pick('A2', { categoryId: null })]);
    expect(h.insertProducts.mock.calls[0][0].map((p: { isActive: boolean }) => p.isActive)).toEqual([false, false]);
    expect(h.insertProductCategories).toHaveBeenCalledWith([], 'tx');
    expect(r).toMatchObject({ created: 2, inactive: 2 });
  });

  it('creates the new categories once and only the used ones', async () => {
    cat.findOrCreateTopCategories.mockResolvedValue(new Map([['Pork', 'c-pork'], ['Rice', 'c-rice']]));
    await confirm(file(line('A1'), line('A2'), line('A3')), [
      pick('A1', { categoryId: null, newCategoryName: 'Pork' }), pick('A2', { categoryId: null, newCategoryName: 'Pork', storage: 'shelf' }), pick('A3', { categoryId: null, newCategoryName: 'Rice', storage: 'shelf' }),
    ]);
    expect(cat.findOrCreateTopCategories).toHaveBeenCalledTimes(1);
    expect(cat.findOrCreateTopCategories).toHaveBeenCalledWith(actor, [{ name: 'Pork', coldChainRequired: true }, { name: 'Rice', coldChainRequired: false }], 'tx');
    expect(h.insertProductCategories.mock.calls[0][0].map((c: { categoryId: string }) => c.categoryId)).toEqual(['c-pork', 'c-pork', 'c-rice']);
  });

  it('refuses new categories without permission', async () => {
    const err = await failure(confirm(file(line('A1')), [pick('A1', { categoryId: null, newCategoryName: 'Pork' })], false));
    expect([err.status, err.message]).toEqual([403, "You can't create categories"]);
  });

  it('skips items someone else imported since the preview', async () => {
    h.findProductSkus.mockResolvedValue(['a1']);
    const r = await confirm(file(line('A1'), line('A2')), [pick('A1'), pick('A2')]);
    expect(h.insertProducts.mock.calls[0][0].map((p: { sku: string }) => p.sku)).toEqual(['A2']);
    expect(r).toMatchObject({ created: 1, alreadyInApp: 1 });
  });

  it('counts unticked items', async () => {
    expect(await confirm(file(line('A1'), line('A2')), [pick('A1')])).toMatchObject({ created: 1, notImported: 1 });
    expect(h.insertImport).toHaveBeenCalledWith(expect.objectContaining({ created: 1, skipped: 1, updated: 0, wentOffline: 0, importedById: 'actor' }), 'tx');
  });

  it.each([
    ['a row that is not in the file', pick('ZZ'), 'ZZ is not in this file. Load the file again.'],
    ['a bad price', pick('A1', { price: 'x' }), 'A1: Price is not a number'],
    ['no category on an active item', pick('A1', { categoryId: null }), 'A1: Pick a category'],
  ])('refuses %s and saves nothing', async (_l, row, message) => {
    const err = await failure(confirm(file(line('A1')), [row]));
    expect([err.status, err.message]).toEqual([400, message]);
    expect(h.insertProducts).not.toHaveBeenCalled();
  });

  it('refuses a category that was deleted', async () => {
    h.findCategoryIds.mockResolvedValue([]);
    const err = await failure(confirm(file(line('A1')), [pick('A1', { name: 'Pork Ribs' })]));
    expect([err.status, err.message]).toEqual([400, 'The category picked for Pork Ribs was deleted. Pick another one.']);
    expect(h.insertProducts).not.toHaveBeenCalled();
  });

  it('refuses going over the plan limit', async () => {
    h.findProductLimit.mockResolvedValue(2);
    const err = await failure(confirm(file(line('A1'), line('A2'), line('A3')), [pick('A1'), pick('A2'), pick('A3')]));
    expect([err.status, err.code, err.message]).toEqual([409, 'PLAN_LIMIT', 'Plan limit reached: 2 products. 2 of 3 new items fit.']);
  });

  it('refuses when no branch is active', async () => {
    h.findActiveBranchIds.mockResolvedValue([]);
    const err = await failure(confirm(file(line('A1')), [pick('A1')]));
    expect([err.status, err.code]).toEqual([409, 'NO_BRANCH']);
  });
});
