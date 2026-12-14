import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma, h } = vi.hoisted(() => ({
  prisma: { $transaction: (fn: (tx: unknown) => unknown) => fn('tx') },
  h: {
    lockProductImport: vi.fn(),
    findExistingForImport: vi.fn(),
    findClassMaps: vi.fn(),
    upsertClassMaps: vi.fn(),
    findCategoryIds: vi.fn(),
    findActiveBranchIds: vi.fn(),
    findProductLimit: vi.fn(),
    countProducts: vi.fn(),
    insertProduct: vi.fn(),
    updateProductRow: vi.fn(),
    setProductCategory: vi.fn(),
    createBranchRows: vi.fn(),
    updateBranchPrices: vi.fn(),
    setProductOffline: vi.fn(),
    insertImport: vi.fn(),
    findLastImport: vi.fn(),
  },
}));
vi.mock('../../lib/db', () => ({ prisma }));
vi.mock('../../prisma/helper/product', () => h);
const { cat } = vi.hoisted(() => ({ cat: { findOrCreateTopCategory: vi.fn() } }));
vi.mock('../../services/categories', () => cat);

import { confirmImport, previewImport, saveClassMaps } from '../../services/product-import';
import { fileHash } from '../../lib/ibs/parse-items';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import type { ExistingProduct } from '../../lib/ibs/plan-import';

const actor: SessionUser = { id: 'actor', email: 'a@x.com', userType: 'admin', status: 'active', roleId: 'r', branchId: null, roleScope: 'all_branches' };
const HEAD = 'xCode\tXname\tClass\tFPrice\tPUOM_ID\tTax\tactive\twithSC\tbarcode\tReorder';
const line = (code: string, cls = 'PORK', price = '290.00', unit = 'Kilo', active = 'True') =>
  [code, `NAME ${code}`, cls, price, unit, 'NV', active, 'False', '', '5'].join('\t');
const file = (...rows: string[]) => {
  const bytes = new TextEncoder().encode([HEAD, ...rows].join('\n'));
  return { name: 'items.csv', bytes };
};
const CAT = '0196f0a0-0000-7000-8000-000000000001';
const existing = (o: Partial<ExistingProduct & { branchIds: string[] }> = {}): ExistingProduct & { branchIds: string[] } => ({
  id: 'p1', sku: 'A1', posName: 'NAME A1', unit: 'kg', priceCents: 29000, posTaxCode: 'NV', isActive: true,
  specialDiscountEligible: false, barcode: null, online: false, branchIds: ['b1', 'b2'], ...o,
});

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.findExistingForImport.mockResolvedValue([]);
  h.findClassMaps.mockResolvedValue([{ posClass: 'PORK', categoryId: CAT, storage: 'fresh', skip: false }]);
  h.findActiveBranchIds.mockResolvedValue(['b1', 'b2']);
  h.findProductLimit.mockResolvedValue(null);
  h.countProducts.mockResolvedValue(0);
  h.insertProduct.mockImplementation(async (d: { sku: string }) => ({ id: `new-${d.sku}` }));
  h.insertImport.mockResolvedValue({ id: 'imp1' });
  h.findLastImport.mockResolvedValue(null);
});

const confirm = (f: ReturnType<typeof file>) => confirmImport(actor, f, fileHash(f.bytes));

describe('previewImport', () => {
  it('lists new items and classes with counts', async () => {
    const p = await previewImport(actor, file(line('A1'), line('B1', 'BEEF')));
    expect(p.create.map((i) => i.sku)).toEqual(['A1', 'B1']);
    expect(p.unmappedClasses).toEqual(['BEEF']);
    expect(p.classes).toEqual([
      { posClass: 'BEEF', itemCount: 1, map: null },
      { posClass: 'PORK', itemCount: 1, map: { posClass: 'PORK', categoryId: CAT, storage: 'fresh', skip: false } },
    ]);
    expect(p.fileHash).toHaveLength(64);
  });

  it('names products missing from the file', async () => {
    h.findExistingForImport.mockResolvedValue([existing({ sku: 'GONE', posName: 'OLD ONE' })]);
    expect((await previewImport(actor, file(line('A1')))).notInFile).toEqual([{ sku: 'GONE', posName: 'OLD ONE' }]);
  });

  it('counts products missing rows for a newly opened branch', async () => {
    h.findExistingForImport.mockResolvedValue([existing({ branchIds: ['b1'] })]);
    const p = await previewImport(actor, file(line('A1')));
    expect(p.unchanged).toBe(1);
    expect(p.missingBranchRows).toBe(1);
  });

  it('works on the real fixture', async () => {
    const bytes = new Uint8Array(readFileSync(join(__dirname, '../fixtures/ibs-items.tsv')));
    const p = await previewImport(actor, { name: 'ibs-items.tsv', bytes });
    expect(p.errors).toEqual([]);
    expect(p.unmappedClasses).toEqual(['BEEF', 'FROZEN', 'GROCERY', 'JMS PRODUCT', 'LAMAS', 'MANOK', 'RICE']);
  });
});

describe('saveClassMaps', () => {
  const NEW = '0196f0a0-0000-7000-8000-0000000000aa';
  const allow = { canCreateCategories: true };
  const row = (posClass: string, o: Record<string, unknown> = {}) => ({ posClass, categoryId: null, storage: 'fresh' as const, skip: false, ...o });

  it('creates one category for two rows with the same new name', async () => {
    cat.findOrCreateTopCategory.mockResolvedValue({ id: NEW, created: true });
    h.findCategoryIds.mockResolvedValue([NEW]);
    const r = await saveClassMaps(actor, [row('FROZEN', { newCategoryName: 'Frozen' }), row('FROZEN JOWL', { newCategoryName: ' frozen ', storage: 'shelf' })], allow);
    expect(cat.findOrCreateTopCategory).toHaveBeenCalledTimes(1);
    expect(cat.findOrCreateTopCategory).toHaveBeenCalledWith(actor, 'Frozen', true, 'tx');
    expect(h.upsertClassMaps).toHaveBeenCalledWith([
      { posClass: 'FROZEN', categoryId: NEW, storage: 'fresh', skip: false },
      { posClass: 'FROZEN JOWL', categoryId: NEW, storage: 'shelf', skip: false },
    ], 'tx');
    expect(r).toEqual({ created: 1 });
  });

  it('categoryId wins over a new name', async () => {
    h.findCategoryIds.mockResolvedValue([CAT]);
    const r = await saveClassMaps(actor, [row('PORK', { categoryId: CAT, newCategoryName: 'Pork' })], allow);
    expect(cat.findOrCreateTopCategory).not.toHaveBeenCalled();
    expect(r).toEqual({ created: 0 });
  });

  it('skip rows create nothing', async () => {
    h.findCategoryIds.mockResolvedValue([]);
    await saveClassMaps(actor, [row('LAMAS', { skip: true, storage: null, newCategoryName: 'Lamas' })], allow);
    expect(cat.findOrCreateTopCategory).not.toHaveBeenCalled();
  });

  it('refuses new categories without permission', async () => {
    const err = await failure(saveClassMaps(actor, [row('PORK', { newCategoryName: 'Pork' })], { canCreateCategories: false }));
    expect([err.status, err.message]).toEqual([403, "You can't create categories"]);
    expect(h.upsertClassMaps).not.toHaveBeenCalled();
  });

  it('refuses a category that no longer exists', async () => {
    h.findCategoryIds.mockResolvedValue([]);
    const err = await failure(saveClassMaps(actor, [{ posClass: 'PORK', categoryId: CAT, storage: 'fresh', skip: false }], { canCreateCategories: true }));
    expect(err.status).toBe(400);
  });

  it('saves skip maps without a category', async () => {
    h.findCategoryIds.mockResolvedValue([]);
    await saveClassMaps(actor, [{ posClass: 'LAMAS', categoryId: null, storage: null, skip: true }], { canCreateCategories: true });
    expect(h.upsertClassMaps).toHaveBeenCalledWith([{ posClass: 'LAMAS', categoryId: null, storage: null, skip: true }], 'tx');
  });
});

describe('confirmImport', () => {
  it('refuses a different file', async () => {
    const err = await failure(confirmImport(actor, file(line('A1')), 'a'.repeat(64)));
    expect([err.status, err.code, err.message]).toEqual([409, 'FILE_CHANGED', 'This file differs from the one you previewed. Preview it again.']);
  });

  it('refuses unmapped classes', async () => {
    const err = await failure(confirm(file(line('A1', 'PORK'), line('B1', 'BEEF'), line('C1', 'ARK'))));
    expect([err.status, err.code, err.message]).toEqual([409, 'UNMAPPED', 'Map these iBS classes first: ARK, BEEF']);
  });

  it('refuses going over the plan limit', async () => {
    h.findProductLimit.mockResolvedValue(2);
    const err = await failure(confirm(file(line('A1'), line('A2'), line('A3'))));
    expect([err.status, err.code, err.message]).toEqual([409, 'PLAN_LIMIT', 'Plan limit reached: 2 products. 2 of 3 new items fit.']);
  });

  it('creates a product offline on every active branch', async () => {
    await confirm(file(line('A1')));
    expect(h.insertProduct).toHaveBeenCalledWith(expect.objectContaining({
      sku: 'A1', name: 'Name A1', posName: 'NAME A1', unit: 'kg', soldByWeight: true, storage: 'fresh', isActive: true,
      createdById: 'actor', updatedById: 'actor', lastImportedAt: expect.any(Date),
    }), 'tx');
    expect(h.setProductCategory).toHaveBeenCalledWith('new-A1', CAT, 'tx');
    expect(h.createBranchRows).toHaveBeenCalledWith([
      { productId: 'new-A1', branchId: 'b1', priceCents: 29000, isAvailable: false, reorderPoint: 5, updatedById: 'actor' },
      { productId: 'new-A1', branchId: 'b2', priceCents: 29000, isAvailable: false, reorderPoint: 5, updatedById: 'actor' },
    ], 'tx');
  });

  it('updates the price on every branch row', async () => {
    h.findExistingForImport.mockResolvedValue([existing()]);
    await confirm(file(line('A1', 'PORK', '300.00')));
    expect(h.updateBranchPrices).toHaveBeenCalledWith('p1', 30000, 'actor', 'tx');
    expect(h.updateProductRow).toHaveBeenCalledWith('p1', expect.objectContaining({ updatedById: 'actor', lastImportedAt: expect.any(Date) }), 'tx');
    expect(h.setProductCategory).not.toHaveBeenCalled();
  });

  it('creates missing branch rows offline for an unchanged product', async () => {
    h.findExistingForImport.mockResolvedValue([existing()]);
    await confirm(file(line('A1')));
    expect(h.updateProductRow).not.toHaveBeenCalled();
    expect(h.createBranchRows).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ productId: 'p1', branchId: 'b2', isAvailable: false, priceCents: 29000 }),
    ]), 'tx');
  });

  it('clears weight settings when the unit changes', async () => {
    h.findExistingForImport.mockResolvedValue([existing()]);
    await confirm(file(line('A1', 'PORK', '290.00', 'PC')));
    expect(h.updateProductRow).toHaveBeenCalledWith('p1', expect.objectContaining({
      unit: 'piece', soldByWeight: false, weightChoicesG: [], minWeightG: null, estWeightG: null,
    }), 'tx');
  });

  it('switches an online product priced 0 offline', async () => {
    h.findExistingForImport.mockResolvedValue([existing({ online: true })]);
    const r = await confirm(file(line('A1', 'PORK', '0.00')));
    expect(h.setProductOffline).toHaveBeenCalledWith('p1', 'actor', 'tx');
    expect(r.wentOffline).toBe(1);
  });

  it('records the import', async () => {
    const f = file(line('A1'), line('X', 'PORK', 'abc'));
    const r = await confirm(f);
    expect(h.insertImport).toHaveBeenCalledWith({
      fileName: 'items.csv', fileHash: fileHash(f.bytes), created: 1, updated: 0, unchanged: 0, skipped: 0, errors: 1,
      wentOffline: 0, importedById: 'actor',
    }, 'tx');
    expect(r).toEqual({ importId: 'imp1', created: 1, updated: 0, unchanged: 0, skipped: 0, errors: 1, wentOffline: 0 });
  });

  it('locks before reading existing products', async () => {
    const order: string[] = [];
    h.lockProductImport.mockImplementation(async () => { order.push('lock'); });
    h.findExistingForImport.mockImplementation(async () => { order.push('read'); return []; });
    await confirm(file(line('A1')));
    expect(order).toEqual(['lock', 'read']);
  });
});
