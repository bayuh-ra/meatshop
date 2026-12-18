// Database queries for Price Lists. Rules live in services/pricing.ts.
// Price history is the audit_logs rows written by recordPriceChange (entity 'branch_product', action 'price_change').
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';
import { ACTOR_SELECT } from '../../lib/actor-label';

type Db = Prisma.TransactionClient | typeof prisma;

export const PRICE_ENTITY = 'branch_product';
export const PRICE_ACTION = 'price_change';
const PRICE_MODULE = 'branch_products';

export type PriceChangeRecord = { branchProductId: string; branchId: string; oldCents: number | null; newCents: number };

/** Writes one audit_logs row per price change. oldCents is null when the price is first set. */
export async function recordPriceChanges(tx: Db, actorId: string, changes: PriceChangeRecord[]): Promise<void> {
  if (!changes.length) return;
  const moduleId = (await tx.module.findUnique({ where: { key: PRICE_MODULE }, select: { id: true } }))?.id ?? null;
  await tx.auditLog.createMany({
    data: changes.map((c) => ({
      userId: actorId,
      branchId: c.branchId,
      moduleId,
      action: PRICE_ACTION,
      entity: PRICE_ENTITY,
      entityId: c.branchProductId,
      oldValues: { priceCents: c.oldCents },
      newValues: { priceCents: c.newCents },
    })),
  });
}

export function recordPriceChange(tx: Db, c: PriceChangeRecord & { actorId: string }): Promise<void> {
  const { actorId, ...change } = c;
  return recordPriceChanges(tx, actorId, [change]);
}

/** Selling branches shown as price columns: open or paused, limited to one branch for own-branch staff. */
export function findPriceBranches(onlyBranchId: string | null) {
  return prisma.branch.findMany({
    where: { type: 'store', status: { in: ['active', 'paused'] }, ...(onlyBranchId ? { id: onlyBranchId } : {}) },
    select: { id: true, name: true },
    orderBy: { code: 'asc' },
  });
}

export function findProductsForPricing(branchIds: string[]) {
  return prisma.product.findMany({
    select: {
      id: true, sku: true, name: true, isActive: true, unit: true,
      productCategories: { select: { category: { select: { id: true, name: true } } }, take: 1 },
      branchProducts: { where: { branchId: { in: branchIds } }, select: { id: true, branchId: true, priceCents: true } },
    },
    orderBy: { name: 'asc' },
  });
}

export function findBranchPrice(productId: string, branchId: string, db: Db) {
  return db.branchProduct.findUnique({ where: { productId_branchId: { productId, branchId }, branch: { type: 'store' } }, select: { id: true, priceCents: true } });
}

export function findBranchProductsByIds(ids: string[], db: Db) {
  return db.branchProduct.findMany({ where: { id: { in: ids }, branch: { type: 'store' } }, select: { id: true, branchId: true } });
}

/** Sets a price only if it is still `oldCents`. Returns false when someone changed it first. */
export async function updatePriceIfUnchanged(id: string, oldCents: number, newCents: number, updatedById: string, db: Db): Promise<boolean> {
  const r = await db.branchProduct.updateMany({ where: { id, priceCents: oldCents }, data: { priceCents: newCents, updatedById } });
  return r.count === 1;
}

/** The category and all its subcategories. */
export async function findCategoryWithChildren(categoryId: string): Promise<string[]> {
  const rows = await prisma.category.findMany({ where: { OR: [{ id: categoryId }, { parentId: categoryId }] }, select: { id: true } });
  return rows.map((r) => r.id);
}

/** Branch rows for a bulk preview; `categoryIds` null = every product. */
export function findBranchProductsForBulk(branchIds: string[], categoryIds: string[] | null) {
  return prisma.branchProduct.findMany({
    where: {
      branchId: { in: branchIds },
      ...(categoryIds ? { product: { productCategories: { some: { categoryId: { in: categoryIds } } } } } : {}),
    },
    select: {
      id: true, branchId: true, priceCents: true,
      product: { select: { id: true, sku: true, name: true } },
      branch: { select: { name: true, code: true } },
    },
    orderBy: [{ product: { name: 'asc' } }, { branch: { code: 'asc' } }],
  });
}

export function findPriceChanges(where: { createdAt?: { gte: Date; lt: Date }; branchId?: string; entityId?: { in: string[] } }, limit: number) {
  return prisma.auditLog.findMany({
    where: { entity: PRICE_ENTITY, action: PRICE_ACTION, ...where },
    select: { id: true, entityId: true, branchId: true, oldValues: true, newValues: true, createdAt: true, user: ACTOR_SELECT, branch: { select: { name: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  });
}

export async function findBranchProductIds(productId: string, branchId?: string): Promise<string[]> {
  return (await prisma.branchProduct.findMany({ where: { productId, branchId }, select: { id: true } })).map((b) => b.id);
}

export function findBranchProductLabels(ids: string[]) {
  return prisma.branchProduct.findMany({ where: { id: { in: ids } }, select: { id: true, product: { select: { id: true, sku: true, name: true } } } });
}
