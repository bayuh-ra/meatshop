// iBS import, Add product rules and new-branch rows against a real Postgres (the Neon "test" branch).
// Codes and names are tagged and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { fileHash } from '../../lib/ibs/parse-items';
import { confirmImport, previewImport } from '../../services/product-import';
import { findOrCreateTopCategories } from '../../services/categories';
import { createBranch, updateBranch } from '../../services/branches';
import { setOnline, updateProduct } from '../../services/products';
import type { ImportRowInput } from '../../schema/product';

const TAG = `ZZT${Date.now()}`;
const FILE = `${TAG}.tsv`;
let actor: SessionUser;
let catA: string;
const branchIds: string[] = [];
let branchLimit: number | null = null;

const HEAD = 'xCode\tXname\tClass\tFPrice\tPUOM_ID\tTax\tactive\twithSC\tbarcode\tReorder';
const file = (prefix: string, n: number) => ({
  name: FILE,
  bytes: new TextEncoder().encode(
    [HEAD, ...Array.from({ length: n }, (_, i) => [`${TAG}-${prefix}${i}`, `ITEM ${i}`, 'PORK', `${100 + i}.00`, i % 3 ? 'PC' : 'Kilo', 'NV', 'True', 'False', '', '2'].join('\t'))].join('\r\n'),
  ),
});
const pick = (prefix: string, i: number, o: Partial<ImportRowInput> = {}): ImportRowInput => ({
  code: `${TAG}-${prefix}${i}`, name: `Item ${i}`, price: `${100 + i}.00`, unit: i % 3 ? 'piece' : 'kg', storage: 'fresh', categoryId: catA, newCategoryName: null, ...o,
});
const all = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => pick(prefix, i));
const run = (f: ReturnType<typeof file>, rows: ImportRowInput[]) => confirmImport(actor, f, fileHash(f.bytes), rows, { canCreateCategories: true });
const productsOf = (prefix: string) => prisma.product.count({ where: { sku: { startsWith: `${TAG}-${prefix}` } } });

async function cleanup() {
  const products = { sku: { startsWith: TAG } };
  const bp = await prisma.branchProduct.findMany({ where: { OR: [{ product: products }, { branchId: { in: branchIds } }] }, select: { id: true } });
  const bpIds = bp.map((b) => b.id);
  await prisma.auditLog.deleteMany({ where: { entity: 'branch_product', entityId: { in: bpIds } } });
  await prisma.branchProduct.deleteMany({ where: { id: { in: bpIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
  await prisma.product.deleteMany({ where: products });
  await prisma.posImport.deleteMany({ where: { fileName: FILE } });
  await prisma.category.deleteMany({ where: { name: { startsWith: TAG } } });
  if (branchLimit !== null) await prisma.planLimit.update({ where: { key: 'branches' }, data: { value: branchLimit } });
}

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  actor = { id: u.id, email: u.email, userType: 'super_admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'platform' };
  catA = (await prisma.category.create({ data: { name: `${TAG} A`, slug: `${TAG.toLowerCase()}-a`, sortOrder: 9999 }, select: { id: true } })).id;
});
afterAll(cleanup);

describe('confirmImport on the test branch', () => {
  it('adds products offline at every active branch, with a price history row each', async () => {
    const f = file('a', 12);
    expect(await run(f, all('a', 12))).toMatchObject({ created: 12, inactive: 0, alreadyInApp: 0, notImported: 0, changeInIbs: [] });
    const branches = await prisma.branch.count({ where: { status: 'active' } });
    const rows = await prisma.branchProduct.findMany({ where: { product: { sku: { startsWith: `${TAG}-a` } } }, select: { isAvailable: true } });
    expect(rows).toHaveLength(12 * branches);
    expect(rows.every((r) => !r.isAvailable)).toBe(true);

    const three = await prisma.branchProduct.findMany({ where: { product: { sku: `${TAG}-a3` } }, select: { id: true, priceCents: true } });
    expect(three.every((r) => r.priceCents === 10300)).toBe(true);
    const logs = await prisma.auditLog.findMany({ where: { entity: 'branch_product', action: 'price_change', entityId: { in: three.map((r) => r.id) } } });
    expect(logs).toHaveLength(branches);
    expect(logs[0]).toMatchObject({ userId: actor.id, oldValues: { priceCents: null }, newValues: { priceCents: 10300 } });
    expect(await prisma.productCategory.count({ where: { categoryId: catA, product: { sku: { startsWith: `${TAG}-a` } } } })).toBe(12);
  });

  it('running the same file again adds and changes nothing', async () => {
    await prisma.branchProduct.updateMany({ where: { product: { sku: `${TAG}-a1` } }, data: { priceCents: 32000, isAvailable: true } });
    const f = file('a', 12);
    expect(await previewImport(f)).toMatchObject({ rows: [], alreadyInApp: 12 });
    expect(await run(f, all('a', 12).map((r) => ({ ...r, name: 'Changed', price: '5' })))).toMatchObject({ created: 0, alreadyInApp: 12 });
    expect(await productsOf('a')).toBe(12);
    const rows = await prisma.branchProduct.findMany({ where: { product: { sku: `${TAG}-a1` } }, select: { priceCents: true, isAvailable: true, product: { select: { name: true } } } });
    expect(rows.every((r) => r.priceCents === 32000 && r.isAvailable && r.product.name === 'Item 1')).toBe(true);
  });

  it('two people importing the same file at once add each item once', async () => {
    const f = file('b', 8);
    const [x, y] = await Promise.all([run(f, all('b', 8)), run(f, all('b', 8))]);
    expect([x.created, y.created].sort()).toEqual([0, 8]);
    expect(await productsOf('b')).toBe(8);
  });

  it('switching online while someone makes it inactive never leaves an inactive product online', async () => {
    const f = file('r', 1);
    await run(f, all('r', 1));
    const row = await prisma.branchProduct.findFirstOrThrow({ where: { product: { sku: `${TAG}-r0` } }, select: { productId: true, branchId: true } });
    for (let i = 0; i < 6; i++) {
      await updateProduct(actor, row.productId, { isActive: true });
      await Promise.allSettled([
        new Promise((r) => setTimeout(r, i * 25)).then(() => updateProduct(actor, row.productId, { isActive: false })),
        setOnline(actor, row.productId, row.branchId, true),
      ]);
      const after = await prisma.branchProduct.findFirstOrThrow({ where: row, select: { isAvailable: true, product: { select: { isActive: true } } } });
      expect(after, `round ${i}`).toEqual({ isAvailable: false, product: { isActive: false } });
    }
  });

  it('saves nothing when a picked category is gone', async () => {
    const f = file('c', 3);
    const rows = [pick('c', 0), pick('c', 1), pick('c', 2, { categoryId: '0196f0a0-0000-7000-8000-00000000dead' })];
    await expect(run(f, rows)).rejects.toThrow('The category picked for Item 2 was deleted');
    expect(await productsOf('c')).toBe(0);
  });

  it('uses the same number of queries for 10 and 60 items', async () => {
    let n = 0;
    const real = Client.prototype.query;
    const counted = async (prefix: string, items: number) => {
      const before = n;
      await run(file(prefix, items), all(prefix, items));
      return n - before;
    };
    Client.prototype.query = function (this: unknown, ...a: unknown[]) {
      n++;
      return (real as (...x: unknown[]) => unknown).apply(this, a);
    } as typeof real;
    try {
      const ten = await counted('d', 10);
      const sixty = await counted('e', 60); // the test plan allows 120 products
      expect(ten).toBeGreaterThan(5);
      expect(ten).toBeLessThan(40);
      expect(sixty).toBe(ten);
    } finally {
      Client.prototype.query = real;
    }
    expect(await productsOf('e')).toBe(60);
  });
});

describe('findOrCreateTopCategories', () => {
  it('reuses a name in any case, and two runs at once make one hidden category', async () => {
    const want = [{ name: `${TAG} a`, coldChainRequired: true }, { name: `${TAG} New`, coldChainRequired: true }];
    const go = () => prisma.$transaction((tx) => findOrCreateTopCategories(actor, want, tx), { timeout: 30_000, maxWait: 10_000 });
    const [x, y] = await Promise.all([go(), go()]);
    expect(x.get(`${TAG} a`)).toBe(catA);
    expect(x.get(`${TAG} New`)).toBe(y.get(`${TAG} New`));
    const made = await prisma.category.findMany({ where: { name: `${TAG} New` } });
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ parentId: null, isActive: false, coldChainRequired: true });
  });
});

describe('new branches', () => {
  const branch = (code: string, status: 'active' | 'paused') =>
    createBranch(actor, { code, name: `${TAG} ${code}`, phone: '09170000000', openingHours: undefined, pickupInstructions: undefined, status, deliveryEnabled: false, pickupEnabled: false });
  const rowAt = (branchId: string) =>
    prisma.branchProduct.findFirst({ where: { branchId, product: { sku: `${TAG}-a1` } }, select: { id: true, priceCents: true, isAvailable: true, reorderPoint: true } });

  it('an active branch gets every product, offline, at the current price; a paused one gets them when it opens', async () => {
    const limit = await prisma.planLimit.findUnique({ where: { key: 'branches' }, select: { value: true } });
    if (limit) {
      branchLimit = limit.value;
      await prisma.planLimit.update({ where: { key: 'branches' }, data: { value: 10_000 } });
    }
    const open = await branch(`ZA${TAG.slice(-8)}`, 'active');
    branchIds.push(open.id);
    const row = await rowAt(open.id);
    expect(row).toMatchObject({ priceCents: 32000, isAvailable: false, reorderPoint: 2 });
    expect(await prisma.auditLog.count({ where: { entity: 'branch_product', action: 'price_change', entityId: row!.id } })).toBe(1);

    const later = await branch(`ZB${TAG.slice(-8)}`, 'paused');
    branchIds.push(later.id);
    expect(await rowAt(later.id)).toBeNull();
    await updateBranch(actor, later.id, { status: 'active' });
    expect(await rowAt(later.id)).toMatchObject({ priceCents: 32000, isAvailable: false });
  });
});
