// Database queries for products and the iBS import. Rules live in services/product-import.ts and services/products.ts.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';
import { ACTOR_SELECT } from '../../lib/actor-label';
import type { ClassMap, ExistingProduct } from '../../lib/ibs/plan-import';

type Db = Prisma.TransactionClient | typeof prisma;

/** Serialises imports, so two confirms can't both create the same codes. */
export async function lockProductImport(db: Db): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('product_import'))`;
}

/** Existing products as the planner sees them, plus which branches already have a row. */
export async function findExistingForImport(db: Db = prisma): Promise<(ExistingProduct & { branchIds: string[] })[]> {
  const rows = await db.product.findMany({
    select: {
      id: true, sku: true, posName: true, unit: true, posTaxCode: true, isActive: true, specialDiscountEligible: true, barcode: true,
      branchProducts: { select: { branchId: true, priceCents: true, isAvailable: true } },
    },
  });
  return rows.map(({ branchProducts: bp, ...p }) => ({
    ...p,
    priceCents: bp[0]?.priceCents ?? null,
    online: bp.some((b) => b.isAvailable),
    branchIds: bp.map((b) => b.branchId),
  }));
}

export async function findClassMaps(db: Db = prisma): Promise<ClassMap[]> {
  return db.posClassMap.findMany({ select: { posClass: true, categoryId: true, storage: true, skip: true } });
}

export async function upsertClassMaps(maps: ClassMap[], db: Db): Promise<void> {
  for (const m of maps) {
    const data = { categoryId: m.skip ? null : m.categoryId, storage: m.skip ? null : m.storage, skip: m.skip };
    await db.posClassMap.upsert({ where: { posClass: m.posClass }, create: { posClass: m.posClass, ...data }, update: data });
  }
}

export async function findCategoryIds(ids: string[], db: Db): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await db.category.findMany({ where: { id: { in: ids } }, select: { id: true } });
  return rows.map((r) => r.id);
}

export async function findActiveBranchIds(db: Db): Promise<string[]> {
  const rows = await db.branch.findMany({ where: { status: 'active' }, select: { id: true }, orderBy: { code: 'asc' } });
  return rows.map((r) => r.id);
}

/** The tenant's product limit; null = no limit row = no limit. */
export async function findProductLimit(db: Db): Promise<number | null> {
  return (await db.planLimit.findUnique({ where: { key: 'products' }, select: { value: true } }))?.value ?? null;
}

export function countProducts(db: Db): Promise<number> {
  return db.product.count();
}

export function insertProduct(data: Prisma.ProductUncheckedCreateInput, db: Db) {
  return db.product.create({ data, select: { id: true } });
}

export function updateProductRow(id: string, data: Prisma.ProductUncheckedUpdateInput, db: Db) {
  return db.product.update({ where: { id }, data, select: { id: true } });
}

export async function setProductCategory(productId: string, categoryId: string, db: Db): Promise<void> {
  await db.productCategory.deleteMany({ where: { productId } });
  await db.productCategory.create({ data: { productId, categoryId } });
}

/** Adds the missing branch rows; existing ones are left alone. */
export async function createBranchRows(rows: Prisma.BranchProductCreateManyInput[], db: Db): Promise<void> {
  if (rows.length) await db.branchProduct.createMany({ data: rows, skipDuplicates: true });
}

export async function updateBranchPrices(productId: string, priceCents: number, updatedById: string, db: Db): Promise<void> {
  await db.branchProduct.updateMany({ where: { productId }, data: { priceCents, updatedById } });
}

export async function setProductOffline(productId: string, updatedById: string, db: Db): Promise<void> {
  await db.branchProduct.updateMany({ where: { productId }, data: { isAvailable: false, updatedById } });
}

export function insertImport(data: Prisma.PosImportUncheckedCreateInput, db: Db) {
  return db.posImport.create({ data, select: { id: true } });
}

export function findLastImport(db: Db = prisma) {
  return db.posImport.findFirst({ orderBy: { importedAt: 'desc' }, select: { importedAt: true, importedBy: ACTOR_SELECT } });
}

// ---------- Products screen ----------

const LIST_ROW = {
  id: true, sku: true, name: true, posName: true, posTaxCode: true, unit: true, soldByWeight: true, isActive: true,
  specialDiscountEligible: true, barcode: true, description: true, size: true, storage: true, weightChoicesG: true,
  minWeightG: true, lastImportedAt: true,
  updatedBy: ACTOR_SELECT,
  productCategories: { select: { category: { select: { id: true, name: true } } }, take: 1 },
  productCutOptions: { select: { cutOptionId: true } },
  productImages: { select: { id: true, url: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } },
} as const;

/** All products; branch rows limited by `branchFilter` ({} = every branch). */
export function findProductsForList(branchFilter: { branchId?: string }) {
  return prisma.product.findMany({
    select: {
      ...LIST_ROW,
      branchProducts: {
        where: branchFilter,
        select: { branchId: true, priceCents: true, isAvailable: true, branch: { select: { name: true, code: true } } },
        orderBy: { branch: { code: 'asc' } },
      },
    },
    orderBy: { name: 'asc' },
  });
}

export async function findProductForEdit(id: string, db: Db) {
  const p = await db.product.findUnique({
    where: { id },
    select: { id: true, soldByWeight: true, productCategories: { select: { categoryId: true }, take: 1 } },
  });
  return p ? { id: p.id, soldByWeight: p.soldByWeight, categoryId: p.productCategories[0]?.categoryId ?? null } : null;
}

export function findCategory(id: string, db: Db) {
  return db.category.findUnique({ where: { id }, select: { id: true, parentId: true } });
}

/** Of these cut ids, the active ones offered on this top-level category. */
export async function findOfferedCutIds(topCategoryId: string, ids: string[], db: Db): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await db.cutOptionCategory.findMany({
    where: { categoryId: topCategoryId, cutOptionId: { in: ids }, cutOption: { isActive: true } },
    select: { cutOptionId: true },
  });
  return rows.map((r) => r.cutOptionId);
}

export async function setProductCutOptions(productId: string, ids: string[], db: Db): Promise<void> {
  await db.productCutOption.deleteMany({ where: { productId } });
  if (ids.length) await db.productCutOption.createMany({ data: ids.map((cutOptionId) => ({ productId, cutOptionId })) });
}

export function findBranchProduct(productId: string, branchId: string, db: Db) {
  return db.branchProduct.findUnique({
    where: { productId_branchId: { productId, branchId } },
    select: { priceCents: true, product: { select: { isActive: true, _count: { select: { productCategories: true } } } } },
  });
}

export async function setAvailability(productId: string, branchId: string, isAvailable: boolean, updatedById: string, db: Db): Promise<void> {
  await db.branchProduct.update({ where: { productId_branchId: { productId, branchId } }, data: { isAvailable, updatedById } });
}

export function countPhotos(productId: string, db: Db) {
  return db.productImage.count({ where: { productId } });
}

export function insertPhoto(data: Prisma.ProductImageUncheckedCreateInput, db: Db) {
  return db.productImage.create({ data, select: { id: true } });
}

export function findPhoto(id: string, db: Db) {
  return db.productImage.findUnique({ where: { id }, select: { id: true, productId: true, storageKey: true } });
}

export async function deletePhotoRow(id: string, db: Db): Promise<void> {
  await db.productImage.delete({ where: { id } });
}

/** Sets sortOrder from the order of `ids` (all must belong to the product). Returns how many matched. */
export async function setPhotoOrder(productId: string, ids: string[], db: Db): Promise<number> {
  let n = 0;
  for (const [i, id] of ids.entries()) n += (await db.productImage.updateMany({ where: { id, productId }, data: { sortOrder: i } })).count;
  return n;
}
