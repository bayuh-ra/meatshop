// Database queries for products and the iBS import. Rules live in services/product-import.ts and services/products.ts.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';
import { ACTOR_SELECT } from '../../lib/actor-label';

type Db = Prisma.TransactionClient | typeof prisma;

/** Serialises everything that adds products or branch rows, so nothing is added twice or missed. */
export async function lockProductImport(db: Db): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('product_import'))`;
}

export async function findProductSkus(db: Db = prisma): Promise<string[]> {
  return (await db.product.findMany({ select: { sku: true } })).map((p) => p.sku);
}

export async function findCategoryIds(ids: string[], db: Db): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await db.category.findMany({ where: { id: { in: ids } }, select: { id: true } });
  return rows.map((r) => r.id);
}

/** Open branches that sell; storage locations are left out. */
export async function findActiveBranchIds(db: Db): Promise<string[]> {
  const rows = await db.branch.findMany({ where: { type: 'store', status: 'active' }, select: { id: true }, orderBy: { code: 'asc' } });
  return rows.map((r) => r.id);
}

/** The same branches with their names, for the Add product form. */
export function findActiveBranches(onlyId: string | undefined) {
  return prisma.branch.findMany({ where: { type: 'store', status: 'active', ...(onlyId ? { id: onlyId } : {}) }, select: { id: true, name: true }, orderBy: { code: 'asc' } });
}

export async function findOpenLocationIds(db: Db): Promise<string[]> {
  const rows = await db.branch.findMany({ where: { type: 'storage', status: { not: 'closed' } }, select: { id: true } });
  return rows.map((r) => r.id);
}

/** The tenant's product limit; null = no limit row = no limit. */
export async function findProductLimit(db: Db): Promise<number | null> {
  return (await db.planLimit.findUnique({ where: { key: 'products' }, select: { value: true } }))?.value ?? null;
}

export function countProducts(db: Db): Promise<number> {
  return db.product.count();
}

/** Products whose code looks like this one. `_` and `%` match loosely here, so compare the result again. */
/** Adds many products in one query; returns their ids by item code. */
export async function insertProducts(data: Prisma.ProductCreateManyInput[], db: Db): Promise<Map<string, string>> {
  if (!data.length) return new Map();
  const rows = await db.product.createManyAndReturn({ data, select: { id: true, sku: true } });
  return new Map(rows.map((r) => [r.sku, r.id]));
}

export async function insertProductCategories(data: Prisma.ProductCategoryCreateManyInput[], db: Db): Promise<void> {
  if (data.length) await db.productCategory.createMany({ data });
}

export function updateProductRow(id: string, data: Prisma.ProductUncheckedUpdateInput, db: Db) {
  return db.product.update({ where: { id }, data, select: { id: true } });
}

export async function setProductCategory(productId: string, categoryId: string, db: Db): Promise<void> {
  await db.productCategory.deleteMany({ where: { productId } });
  await db.productCategory.create({ data: { productId, categoryId } });
}

/** Adds the missing branch rows (existing ones are left alone) and returns the new ones. */
export async function createBranchRows(data: Prisma.BranchProductCreateManyInput[], db: Db) {
  if (!data.length) return [];
  return db.branchProduct.createManyAndReturn({ data, skipDuplicates: true, select: { id: true, branchId: true, priceCents: true } });
}

/** Products with no row at this branch, each with its row at the selling branch with the lowest code. */
export async function findProductsMissingAtBranch(branchId: string, db: Db) {
  const rows = await db.product.findMany({
    where: { branchProducts: { none: { branchId } } },
    select: { id: true, branchProducts: { select: { priceCents: true, reorderPoint: true }, where: { branch: { type: 'store' } }, orderBy: { branch: { code: 'asc' } }, take: 1 } },
  });
  return rows.map((p) => ({ productId: p.id, priceCents: p.branchProducts[0]?.priceCents ?? 0, reorderPoint: p.branchProducts[0]?.reorderPoint ?? 0 }));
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
  minWeightG: true, estWeightG: true, basePriceCents: true, costPriceCents: true, lastImportedAt: true, createdAt: true, updatedAt: true,
  createdBy: ACTOR_SELECT,
  updatedBy: ACTOR_SELECT,
  productCategories: { select: { category: { select: { id: true, name: true } } }, take: 1 },
  productCutOptions: { select: { cutOptionId: true } },
  productImages: { select: { id: true, url: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } },
} as const;

/** All products; branch rows limited by `branchFilter` ({} = every selling branch). */
export function findProductsForList(branchFilter: { branchId?: string }, id?: string) {
  return prisma.product.findMany({
    where: { id },
    select: {
      ...LIST_ROW,
      branchProducts: {
        where: { ...branchFilter, branch: { type: 'store' } },
        select: {
          branchId: true, priceCents: true, isAvailable: true, reorderPoint: true, branch: { select: { name: true, code: true } },
          inventoryBatches: { where: { quantity: { gt: 0 } }, select: { quantity: true, expiryDate: true } },
        },
        orderBy: { branch: { code: 'asc' } },
      },
    },
    orderBy: { name: 'asc' },
  });
}

/** Makes changes to one product wait for each other. NO KEY UPDATE, so adding rows that point at it is not blocked. */
export function lockProduct(id: string, db: Db) {
  return db.$executeRaw`SELECT id FROM products WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
}

/** Locks the product and its branch rows, so no order or delivery can start using it between the check and the delete. */
export async function lockProductForDelete(id: string, db: Db): Promise<void> {
  await db.$executeRaw`SELECT id FROM products WHERE id = ${id}::uuid FOR UPDATE`;
  await db.$executeRaw`SELECT id FROM branch_products WHERE product_id = ${id}::uuid ORDER BY id FOR UPDATE`;
}

/** A product with what was recorded for it at any branch. */
export async function findProductForDelete(id: string, db: Db) {
  const p = await db.product.findUnique({ where: { id }, select: { id: true, sku: true, name: true, posName: true, productImages: { select: { storageKey: true } } } });
  if (!p) return null;
  const where = { branchProduct: { productId: id } };
  const used = {
    orders: await db.orderItem.count({ where: { OR: [{ productId: id }, where] } }),
    deliveries: await db.receivingLine.count({ where }),
    movements: await db.inventoryMovement.count({ where }),
    transfers: await db.stockTransferLine.count({ where }),
    counts: await db.physicalCountLine.count({ where }),
    discounts: await db.discount.count({ where }),
  };
  const { productImages, ...rest } = p;
  return { ...rest, photoKeys: productImages.map((i) => i.storageKey), used };
}

/** Writes who deleted the product in the activity log (audit_logs). */
export async function recordProductDelete(actorId: string, p: { id: string; sku: string; name: string; posName: string }, db: Db): Promise<void> {
  const moduleId = (await db.module.findUnique({ where: { key: 'products' }, select: { id: true } }))?.id ?? null;
  const { id, ...oldValues } = p;
  await db.auditLog.create({ data: { userId: actorId, moduleId, action: 'delete', entity: 'product', entityId: id, detail: `Deleted ${p.sku} ${p.name}`, oldValues } });
}

/** Deletes a product with its photos, prices, category and cut links. */
export async function deleteProductRows(id: string, db: Db): Promise<void> {
  await db.productImage.deleteMany({ where: { productId: id } });
  await db.branchProduct.deleteMany({ where: { productId: id } });
  await db.product.delete({ where: { id } });
}

export async function findProductForEdit(id: string, db: Db) {
  const p = await db.product.findUnique({
    where: { id },
    select: { id: true, unit: true, soldByWeight: true, weightChoicesG: true, minWeightG: true, productCategories: { select: { categoryId: true }, take: 1 } },
  });
  if (!p) return null;
  const { productCategories, ...rest } = p;
  return { ...rest, categoryId: productCategories[0]?.categoryId ?? null };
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

/** Like `lockProduct` for many, always in the same order so two saves never wait for each other. */
export function lockProducts(ids: string[], db: Db) {
  return db.$executeRaw`SELECT id FROM products WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR NO KEY UPDATE`;
}

/** These products at one branch, with what decides if they can go online. */
export function findBranchProducts(productIds: string[], branchId: string, db: Db) {
  return db.branchProduct.findMany({
    where: { productId: { in: productIds }, branchId, branch: { type: 'store' } },
    select: { productId: true, priceCents: true, isAvailable: true, product: { select: { name: true, isActive: true, _count: { select: { productCategories: true } } } } },
    orderBy: { product: { name: 'asc' } },
  });
}

export async function setAvailabilityMany(productIds: string[], branchId: string, isAvailable: boolean, updatedById: string, db: Db): Promise<void> {
  await db.branchProduct.updateMany({ where: { productId: { in: productIds }, branchId }, data: { isAvailable, updatedById } });
}

export function findBranchProduct(productId: string, branchId: string, db: Db) {
  return db.branchProduct.findUnique({
    where: { productId_branchId: { productId, branchId }, branch: { type: 'store' } },
    select: { priceCents: true, product: { select: { isActive: true, _count: { select: { productCategories: true } } } } },
  });
}

/** Sets when this branch is told to restock. Returns false when the branch doesn't sell the product. */
export async function setRestockLevel(productId: string, branchId: string, reorderPoint: number, updatedById: string, db: Db): Promise<boolean> {
  const r = await db.branchProduct.updateMany({ where: { productId, branchId, branch: { type: 'store' } }, data: { reorderPoint, updatedById } });
  return r.count === 1;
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
