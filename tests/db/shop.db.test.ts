// Shop catalog against a real Postgres (the Neon "test" branch). Every row is tagged and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import {
  getCategoryPage, getShopProduct, listHomeCategories, listOfferedBranches, listPopular, resolveShopBranch, searchProducts,
} from '../../services/shop';

const STAMP = `${Date.now()}`;
const TAG = `Shop ${STAMP}`;
const slug = (s: string) => `shop-${STAMP}-${s}`;

let A: { id: string }, B: { id: string }, P: { id: string };
let Top: { id: string; slug: string }, Sub: { id: string; slug: string }, Hid: { id: string; slug: string }, HidSub: { id: string; slug: string };
let pA: string, pSub: string, pHid: string, pZero: string, pOff: string, pPct: string;

async function cleanup() {
  const products = await prisma.product.findMany({ where: { sku: { startsWith: `SHOP${STAMP}` } }, select: { id: true } });
  const ids = products.map((p) => p.id);
  await prisma.branchProduct.deleteMany({ where: { productId: { in: ids } } });
  await prisma.product.deleteMany({ where: { id: { in: ids } } });
  await prisma.category.deleteMany({ where: { slug: { startsWith: `shop-${STAMP}-` }, parentId: { not: null } } });
  await prisma.category.deleteMany({ where: { slug: { startsWith: `shop-${STAMP}-` } } });
  await prisma.branch.deleteMany({ where: { code: { startsWith: `S${STAMP.slice(-6)}` } } });
}

const branch = (code: string, status: 'active' | 'paused', delivery: boolean, pickup: boolean) =>
  prisma.branch.create({
    data: { code: `S${STAMP.slice(-6)}${code}`, name: `${TAG} ${code}`, phone: '09170000000', status, deliveryEnabled: delivery, pickupEnabled: pickup },
    select: { id: true },
  });
const category = (key: string, isActive: boolean, parentId: string | null = null) =>
  prisma.category.create({
    data: { name: `${TAG} ${key}`, slug: slug(key), sortOrder: 9000, isActive, parentId, color: parentId ? null : '#e10600' },
    select: { id: true, slug: true },
  });
async function product(key: string, name: string, categoryId: string, isActive: boolean, prices: [string, number][]) {
  const p = await prisma.product.create({
    data: {
      sku: `SHOP${STAMP}${key}`, name, posName: name, unit: 'kg', soldByWeight: true, storage: 'fresh',
      specialDiscountEligible: false, isActive, lastImportedAt: new Date(),
      productCategories: { create: { categoryId } },
      branchProducts: { create: prices.map(([branchId, priceCents]) => ({ branchId, priceCents, isAvailable: true, reorderPoint: 0 })) },
    },
    select: { id: true },
  });
  return p.id;
}

beforeAll(async () => {
  A = await branch('A', 'active', true, false);
  B = await branch('B', 'active', false, true);
  P = await branch('P', 'paused', true, true);
  Top = await category('top', true);
  Sub = await category('sub', true, Top.id);
  Hid = await category('hid', false);
  HidSub = await category('hidsub', true, Hid.id);
  pA = await product('A', `${TAG} Pork Belly`, Top.id, true, [[A.id, 34000]]);
  pSub = await product('S', `${TAG} Ribs`, Sub.id, true, [[A.id, 30000], [B.id, 31000]]);
  pHid = await product('H', `${TAG} Hidden Liver`, HidSub.id, true, [[A.id, 10000]]);
  pZero = await product('Z', `${TAG} Free Bones`, Top.id, true, [[A.id, 0]]);
  pOff = await product('O', `${TAG} Old Item`, Top.id, false, [[A.id, 5000]]);
  pPct = await product('P', `100% Pure_Lard ${STAMP}`, Top.id, true, [[A.id, 9000]]);
});

afterAll(cleanup);

describe('shop catalog', () => {
  it('offers active branches with delivery or pickup, and never a paused one', async () => {
    const ids = (await listOfferedBranches()).map((b) => b.id);
    expect(ids).toEqual(expect.arrayContaining([A.id, B.id]));
    expect(ids).not.toContain(P.id);
  });

  it('cookie garbage or paused branch → default offered branch', async () => {
    const defaultId = (await listOfferedBranches())[0].id;
    expect((await resolveShopBranch('nope'))?.id).toBe(defaultId);
    expect((await resolveShopBranch(undefined))?.id).toBe(defaultId);
    expect((await resolveShopBranch(P.id))?.id).toBe(defaultId);
    expect((await resolveShopBranch(B.id))?.id).toBe(B.id);
  });

  it('lists only sellable products at the branch', async () => {
    const ids = (await getCategoryPage(A.id, Top.slug))!.products.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([pA, pSub, pPct]));
    expect(ids).not.toContain(pZero);
    expect(ids).not.toContain(pOff);
    expect((await getCategoryPage(B.id, Top.slug))!.products.map((p) => p.id)).toEqual([pSub]);
  });

  it('hidden parent hides its subcategory and products', async () => {
    expect(await getCategoryPage(A.id, Hid.slug)).toBeNull();
    expect(await getCategoryPage(A.id, HidSub.slug)).toBeNull();
    expect(await getShopProduct(A.id, pHid)).toBeNull();
    const home = (await listHomeCategories(A.id)).map((c) => c.id);
    expect(home).toContain(Top.id);
    expect(home).not.toContain(Hid.id);
  });

  it('product not sold at the branch → null', async () => {
    expect(await getShopProduct(B.id, pA)).toBeNull();
    const p = await getShopProduct(A.id, pA);
    expect(p).toMatchObject({ id: pA, priceCents: 34000, unit: 'kg', category: { id: Top.id } });
  });

  it('popular lists sellable products only', async () => {
    const ids = (await listPopular(A.id, 50)).map((p) => p.id);
    expect(ids).toContain(pA);
    expect(ids).not.toContain(pHid);
    expect(ids).not.toContain(pZero);
  });

  it('search treats % and _ as text', async () => {
    expect((await searchProducts(A.id, '100%')).map((p) => p.id)).toEqual([pPct]);
    expect((await searchProducts(A.id, `_Lard ${STAMP}`)).map((p) => p.id)).toEqual([pPct]);
    expect(await searchProducts(A.id, '   ')).toEqual([]);
  });
});
