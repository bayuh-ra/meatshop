// iBS import against a real Postgres (the Neon "test" branch). Codes and classes are tagged and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { fileHash } from '../../lib/ibs/parse-items';
import { confirmImport, previewImport, saveClassMaps } from '../../services/product-import';

const TAG = `ZZT${Date.now()}`;
const CLASS_A = `${TAG} PORK`;
const CLASS_B = `${TAG} BEEF`;
let actor: SessionUser;
let catA: string;
let catB: string;

const HEAD = 'xCode\tXname\tClass\tFPrice\tPUOM_ID\tTax\tactive\twithSC\tbarcode\tReorder';
const file = () => {
  const rows = Array.from({ length: 12 }, (_, i) =>
    [`${TAG}-${i}`, `ITEM ${i}`, i % 2 ? CLASS_A : CLASS_B, `${100 + i}.00`, i % 3 ? 'PC' : 'Kilo', 'NV', 'True', 'False', '', '2'].join('\t'));
  return { name: 'dbtest.tsv', bytes: new TextEncoder().encode([HEAD, ...rows].join('\r\n')) };
};

async function cleanup() {
  const where = { sku: { startsWith: TAG } };
  const ids = (await prisma.product.findMany({ where, select: { id: true } })).map((p) => p.id);
  await prisma.branchProduct.deleteMany({ where: { productId: { in: ids } } });
  await prisma.product.deleteMany({ where: { id: { in: ids } } });
  await prisma.posClassMap.deleteMany({ where: { posClass: { startsWith: TAG } } });
  await prisma.posImport.deleteMany({ where: { fileName: 'dbtest.tsv', importedById: actor.id } });
  await prisma.category.deleteMany({ where: { name: { startsWith: TAG } } });
}

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  actor = { id: u.id, email: u.email, userType: 'super_admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'platform' };
  const mk = (name: string, slug: string) =>
    prisma.category.create({ data: { name, slug, sortOrder: 9999 }, select: { id: true } }).then((c) => c.id);
  catA = await mk(`${TAG} A`, `${TAG.toLowerCase()}-a`);
  catB = await mk(`${TAG} B`, `${TAG.toLowerCase()}-b`);
  await saveClassMaps(actor, [
    { posClass: CLASS_A, categoryId: catA, storage: 'fresh', skip: false },
    { posClass: CLASS_B, categoryId: catB, storage: 'frozen', skip: false },
  ], { canCreateCategories: true });
});

afterAll(async () => {
  await cleanup();
});

describe('confirmImport on the test branch', () => {
  it('confirm twice is idempotent', async () => {
    const f = file();
    const first = await confirmImport(actor, f, fileHash(f.bytes));
    expect(first).toMatchObject({ created: 12, updated: 0, errors: 0 });
    const second = await confirmImport(actor, f, fileHash(f.bytes));
    expect(second).toMatchObject({ created: 0, updated: 0, unchanged: 12 });
    expect(await prisma.product.count({ where: { sku: { startsWith: TAG } } })).toBe(12);
    const branches = await prisma.branch.count({ where: { status: 'active' } });
    const rows = await prisma.branchProduct.findMany({ where: { product: { sku: { startsWith: TAG } } }, select: { isAvailable: true } });
    expect(rows).toHaveLength(12 * branches);
    expect(rows.every((r) => !r.isAvailable)).toBe(true);
  });

  it('deleted mapped category needs re-mapping', async () => {
    await prisma.productCategory.deleteMany({ where: { categoryId: catB } });
    await prisma.category.delete({ where: { id: catB } });
    const p = await previewImport(actor, file());
    expect(p.unmappedClasses).toEqual([CLASS_B]);
  });

  it('new name equal to an existing category reuses it', async () => {
    const r = await saveClassMaps(actor, [{ posClass: CLASS_A, categoryId: null, storage: 'fresh', skip: false, newCategoryName: `${TAG} a`.toLowerCase() }], { canCreateCategories: true });
    expect(r).toEqual({ created: 0 });
    const map = await prisma.posClassMap.findUniqueOrThrow({ where: { posClass: CLASS_A } });
    expect(map.categoryId).toBe(catA);
  });

  it('saving twice creates no duplicates', async () => {
    const maps = [
      { posClass: CLASS_A, categoryId: null, storage: 'fresh' as const, skip: false, newCategoryName: `${TAG} New` },
      { posClass: CLASS_B, categoryId: null, storage: 'shelf' as const, skip: false, newCategoryName: `${TAG} NEW` },
    ];
    const [first, second] = await Promise.all([
      saveClassMaps(actor, maps, { canCreateCategories: true }),
      saveClassMaps(actor, maps, { canCreateCategories: true }),
    ]);
    expect(first.created + second.created).toBe(1);
    const cats = await prisma.category.findMany({ where: { name: { equals: `${TAG} New`, mode: 'insensitive' } } });
    expect(cats).toHaveLength(1);
    expect(cats[0]).toMatchObject({ parentId: null, isActive: false, coldChainRequired: true });
    const maps2 = await prisma.posClassMap.findMany({ where: { posClass: { in: [CLASS_A, CLASS_B] } } });
    expect(maps2.every((m) => m.categoryId === cats[0].id)).toBe(true);
  });
});
