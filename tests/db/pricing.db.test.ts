// Price Lists against a real Postgres (the Neon "test" branch).
// Everything created here is tagged with STAMP and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import { bulkApply, bulkPreview, listPriceGrid, listPriceHistory, setPrices } from '../../services/pricing';

const STAMP = Date.now().toString();
const TAG = `ZZ price ${STAMP}`;
const CODE = `PR${STAMP.slice(-6)}`;
let admin: SessionUser;
let staffA: SessionUser;
let A: string;
let B: string;
let Top: string;
let Sub: string;
let p1: string;
let p2: string;
let moduleId: string | null;

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

const bp = (productId: string, branchId: string) =>
  prisma.branchProduct.findUniqueOrThrow({ where: { productId_branchId: { productId, branchId } }, select: { id: true, priceCents: true } });
const logsFor = (ids: string[]) =>
  prisma.auditLog.findMany({ where: { entity: 'branch_product', action: 'price_change', entityId: { in: ids } }, orderBy: { createdAt: 'asc' } });
async function setPrice(productId: string, branchId: string, priceCents: number) {
  await prisma.branchProduct.update({ where: { productId_branchId: { productId, branchId } }, data: { priceCents } });
}
async function allIds(): Promise<string[]> {
  const rows = await prisma.branchProduct.findMany({ where: { productId: { in: [p1, p2] } }, select: { id: true } });
  return rows.map((r) => r.id);
}

const branch = (key: string) =>
  prisma.branch
    .create({ data: { code: `${CODE}${key}`, name: `${TAG} ${key}`, phone: '09170000000', status: 'paused', deliveryEnabled: false, pickupEnabled: false }, select: { id: true } })
    .then((b) => b.id);
const category = (key: string, parentId: string | null = null) =>
  prisma.category
    .create({ data: { name: `${TAG} ${key}`, slug: `zz-price-${STAMP}-${key}`, sortOrder: 9000, parentId, color: parentId ? null : '#e10600' }, select: { id: true } })
    .then((c) => c.id);
async function product(key: string, categoryId: string, priceA: number, priceB: number) {
  const p = await prisma.product.create({
    data: {
      sku: `${CODE}${key}`, name: `${TAG} ${key}`, posName: `${TAG} ${key}`, unit: 'kg', soldByWeight: true, storage: 'fresh',
      specialDiscountEligible: false, isActive: true,
      productCategories: { create: { categoryId } },
      branchProducts: { create: [{ branchId: A, priceCents: priceA, isAvailable: false, reorderPoint: 0 }, { branchId: B, priceCents: priceB, isAvailable: false, reorderPoint: 0 }] },
    },
    select: { id: true },
  });
  return p.id;
}

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  admin = { id: u.id, email: u.email, userType: 'admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  A = await branch('A');
  B = await branch('B');
  staffA = { ...admin, userType: 'branch_staff', branchId: A, roleScope: 'own_branch' };
  Top = await category('top');
  Sub = await category('sub', Top);
  p1 = await product('1', Top, 10000, 20000);
  p2 = await product('2', Sub, 500, 600);
  moduleId = (await prisma.module.findUnique({ where: { key: 'branch_products' }, select: { id: true } }))?.id ?? null;
});

afterAll(async () => {
  const ids = await allIds();
  await prisma.auditLog.deleteMany({ where: { entity: 'branch_product', entityId: { in: ids } } });
  await prisma.branchProduct.deleteMany({ where: { productId: { in: [p1, p2] } } });
  await prisma.product.deleteMany({ where: { id: { in: [p1, p2] } } });
  await prisma.category.deleteMany({ where: { id: Sub } });
  await prisma.category.deleteMany({ where: { id: Top } });
  await prisma.branch.deleteMany({ where: { id: { in: [A, B] } } });
  await prisma.$disconnect();
});

describe('setPrices', () => {
  it('updates each changed branch and writes one audit row per changed branch', async () => {
    const before = await logsFor(await allIds());
    await setPrices(admin, {
      productId: p1,
      prices: [
        { branchId: A, oldCents: 10000, newCents: 11000 },
        { branchId: B, oldCents: 20000, newCents: 20000 }, // unchanged: no row
      ],
    });
    const a = await bp(p1, A);
    expect(a.priceCents).toBe(11000);
    expect((await bp(p1, B)).priceCents).toBe(20000);
    const logs = (await logsFor(await allIds())).slice(before.length);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      entityId: a.id, branchId: A, userId: admin.id, moduleId,
      oldValues: { priceCents: 10000 }, newValues: { priceCents: 11000 },
    });
  });

  it('a stale old price answers 409 PRICE_CHANGED and saves nothing', async () => {
    await setPrice(p1, A, 12000); // someone else changed it
    const before = (await logsFor(await allIds())).length;
    const err = await failure(setPrices(admin, {
      productId: p1,
      prices: [
        { branchId: B, oldCents: 20000, newCents: 25000 },
        { branchId: A, oldCents: 11000, newCents: 13000 },
      ],
    }));
    expect([err.status, err.code, err.message]).toEqual([409, 'PRICE_CHANGED', 'Someone changed this price. Refresh the page.']);
    expect((await bp(p1, A)).priceCents).toBe(12000);
    expect((await bp(p1, B)).priceCents).toBe(20000);
    expect(await logsFor(await allIds())).toHaveLength(before);
  });

  it('branch staff setting another branch answers 403 and saves nothing', async () => {
    const err = await failure(setPrices(staffA, {
      productId: p1,
      prices: [
        { branchId: A, oldCents: 12000, newCents: 12500 },
        { branchId: B, oldCents: 20000, newCents: 21000 },
      ],
    }));
    expect([err.status, err.message]).toEqual([403, 'You can only change your own branch']);
    expect((await bp(p1, A)).priceCents).toBe(12000);
    expect((await bp(p1, B)).priceCents).toBe(20000);
  });

  it('branch staff can set their own branch', async () => {
    await setPrices(staffA, { productId: p1, prices: [{ branchId: A, oldCents: 12000, newCents: 12500 }] });
    expect((await bp(p1, A)).priceCents).toBe(12500);
  });

  it('two saves of the same old price: one wins, the other gets 409', async () => {
    const save = (n: number) => setPrices(admin, { productId: p2, prices: [{ branchId: B, oldCents: 600, newCents: n }] });
    const results = await Promise.allSettled([save(700), save(800)]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const bad = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(bad).toHaveLength(1);
    expect((bad[0].reason as HttpError).code).toBe('PRICE_CHANGED');
    expect([700, 800]).toContain((await bp(p2, B)).priceCents);
    await setPrice(p2, B, 600);
  });
});

describe('listPriceGrid', () => {
  it('admin sees both fixture branches and prices', async () => {
    const g = await listPriceGrid(admin);
    expect(g.branches.map((b) => b.id)).toEqual(expect.arrayContaining([A, B]));
    const row = g.rows.find((r) => r.productId === p2)!;
    expect(row).toMatchObject({ sku: `${CODE}2`, categoryId: Sub, categoryName: `${TAG} sub`, isActive: true, unit: 'kg' });
    expect(row.prices[A].priceCents).toBe(500);
    expect(row.prices[B].priceCents).toBe(600);
  });

  it('branch staff see only their branch', async () => {
    const g = await listPriceGrid(staffA);
    expect(g.branches).toEqual([{ id: A, name: `${TAG} A` }]);
    const row = g.rows.find((r) => r.productId === p1)!;
    expect(Object.keys(row.prices)).toEqual([A]);
  });
});

describe('bulk change', () => {
  it('preview of a category includes its subcategories; rows below ₱0.01 are errors', async () => {
    const lines = await bulkPreview(admin, { categoryId: Top, branchId: A, direction: 'lower', mode: 'peso', amount: 10, round: 'none' });
    const mine = lines.filter((l) => l.productId === p1 || l.productId === p2);
    expect(mine).toHaveLength(2);
    expect(mine.find((l) => l.productId === p1)).toMatchObject({ branchId: A, oldCents: 12500, newCents: 11500, error: null });
    expect(mine.find((l) => l.productId === p2)).toMatchObject({ branchId: A, oldCents: 500, newCents: -500, error: 'Below ₱0.01' });
  });

  it('preview for all visible branches; branch staff are limited to their own', async () => {
    const all = await bulkPreview(admin, { categoryId: Sub, branchId: null, direction: 'raise', mode: 'percent', amount: 10, round: 'none' });
    expect(all.filter((l) => l.productId === p2).map((l) => [l.branchId, l.newCents]).sort()).toEqual([[A, 550], [B, 660]].sort());
    const own = await bulkPreview(staffA, { categoryId: Sub, branchId: null, direction: 'raise', mode: 'percent', amount: 10, round: 'none' });
    expect(own.every((l) => l.branchId === A)).toBe(true);
    expect(await failure(bulkPreview(staffA, { categoryId: Sub, branchId: B, direction: 'raise', mode: 'percent', amount: 10, round: 'none' }))).toMatchObject({ status: 403 });
  });

  it('apply is all-or-nothing: one stale line saves nothing', async () => {
    const a1 = await bp(p1, A);
    const a2 = await bp(p2, A);
    const before = (await logsFor(await allIds())).length;
    const err = await failure(bulkApply(admin, {
      lines: [
        { branchProductId: a1.id, oldCents: 12500, newCents: 13000 },
        { branchProductId: a2.id, oldCents: 499, newCents: 600 }, // stale
      ],
    }));
    expect([err.status, err.code]).toEqual([409, 'PRICE_CHANGED']);
    expect((await bp(p1, A)).priceCents).toBe(12500);
    expect((await bp(p2, A)).priceCents).toBe(500);
    expect(await logsFor(await allIds())).toHaveLength(before);
  });

  it('apply saves every line with one audit row each', async () => {
    const a1 = await bp(p1, A);
    const b2 = await bp(p2, B);
    const before = (await logsFor(await allIds())).length;
    const r = await bulkApply(admin, {
      lines: [
        { branchProductId: a1.id, oldCents: 12500, newCents: 13000 },
        { branchProductId: b2.id, oldCents: 600, newCents: 660 },
      ],
    });
    expect(r).toEqual({ changed: 2 });
    expect((await bp(p1, A)).priceCents).toBe(13000);
    expect((await bp(p2, B)).priceCents).toBe(660);
    expect((await logsFor(await allIds())).length).toBe(before + 2);
  });

  it('branch staff applying a line of another branch answers 403', async () => {
    const b1 = await bp(p1, B);
    const err = await failure(bulkApply(staffA, { lines: [{ branchProductId: b1.id, oldCents: 20000, newCents: 21000 }] }));
    expect(err.status).toBe(403);
    expect((await bp(p1, B)).priceCents).toBe(20000);
  });
});

describe('listPriceHistory', () => {
  it('returns the rows inside the Manila date range, newest first', async () => {
    const a1 = await bp(p1, A);
    const log = (createdAt: string, oldCents: number, newCents: number) =>
      prisma.auditLog.create({
        data: {
          entity: 'branch_product', action: 'price_change', entityId: a1.id, branchId: A, userId: admin.id, moduleId,
          oldValues: { priceCents: oldCents }, newValues: { priceCents: newCents }, createdAt: new Date(createdAt),
        },
      });
    await log('2020-03-09T15:30:00Z', 1, 2); // 23:30 on 9 Mar in Manila: outside
    await log('2020-03-09T16:30:00Z', 3, 4); // 00:30 on 10 Mar in Manila: inside
    await log('2020-03-10T15:59:00Z', 5, 6); // 23:59 on 10 Mar in Manila: inside
    await log('2020-03-10T16:00:00Z', 7, 8); // 00:00 on 11 Mar in Manila: outside

    const rows = await listPriceHistory(admin, { from: '2020-03-10', to: '2020-03-10', branchId: A });
    expect(rows.map((r) => [r.oldCents, r.newCents])).toEqual([[5, 6], [3, 4]]);
    expect(rows[0]).toMatchObject({ productId: p1, sku: `${CODE}1`, productName: `${TAG} 1`, branchId: A, branchName: `${TAG} A` });
    expect(typeof rows[0].byName).toBe('string');

    expect(await listPriceHistory(admin, { from: '2020-03-10', to: '2020-03-10', branchId: B })).toEqual([]);
    expect((await listPriceHistory(staffA, { from: '2020-03-10', to: '2020-03-10' })).length).toBe(2);
    expect(await failure(listPriceHistory(staffA, { from: '2020-03-10', to: '2020-03-10', branchId: B }))).toMatchObject({ status: 403 });
  });
});
