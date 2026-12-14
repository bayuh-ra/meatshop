// Read-only queries for the public shop. The "sellable here" rule lives in sellableAt() so every query uses the same one.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';

/** A category shoppers can see: shown in app, and if it is a subcategory, its parent is shown too. */
export const visibleCategory: Prisma.CategoryWhereInput = {
  isActive: true,
  OR: [{ parentId: null }, { parent: { isActive: true } }],
};

/** Product is active, has a visible category, and is online at this active branch with a price above 0. */
export function sellableAt(branchId: string): Prisma.ProductWhereInput {
  return {
    isActive: true,
    productCategories: { some: { category: visibleCategory } },
    branchProducts: { some: { branchId, isAvailable: true, priceCents: { gt: 0 }, branch: { status: 'active' } } },
  };
}

const CARD = (branchId: string) => ({
  id: true,
  name: true,
  unit: true,
  productImages: { orderBy: { sortOrder: 'asc' as const }, take: 1, select: { url: true, altText: true } },
  productCategories: { select: { category: { select: { id: true, color: true, parent: { select: { color: true } } } } }, take: 1 },
  branchProducts: { where: { branchId }, select: { priceCents: true }, take: 1 },
});

export type CardRow = Prisma.ProductGetPayload<{ select: ReturnType<typeof CARD> }>;

export function findOfferedBranches() {
  return prisma.branch.findMany({
    where: { status: 'active', OR: [{ deliveryEnabled: true }, { pickupEnabled: true }] },
    orderBy: { code: 'asc' },
    select: { id: true, code: true, name: true },
  });
}

const CATEGORY = { id: true, slug: true, name: true, color: true, imageKey: true, sortOrder: true, parentId: true } as const;

export function findVisibleTopCategories() {
  return prisma.category.findMany({ where: { ...visibleCategory, parentId: null }, orderBy: { sortOrder: 'asc' }, select: CATEGORY });
}

export function findVisibleCategoryBySlug(slug: string) {
  return prisma.category.findFirst({ where: { ...visibleCategory, slug }, select: CATEGORY });
}

export function findVisibleChildren(parentId: string) {
  return prisma.category.findMany({ where: { parentId, isActive: true }, orderBy: { sortOrder: 'asc' }, select: CATEGORY });
}

/** Visible children of several parents in one query. */
export function findVisibleChildrenOf(parentIds: string[]) {
  return prisma.category.findMany({ where: { parentId: { in: parentIds }, isActive: true }, select: { id: true, parentId: true } });
}

/** Category ids that have at least one product sellable at the branch. */
export async function findCategoryIdsWithProducts(branchId: string): Promise<Set<string>> {
  const rows = await prisma.productCategory.findMany({
    where: { category: visibleCategory, product: sellableAt(branchId) },
    select: { categoryId: true },
    distinct: ['categoryId'],
  });
  return new Set(rows.map((r) => r.categoryId));
}

export function findCards(branchId: string, where: Prisma.ProductWhereInput, opts: { orderBy: Prisma.ProductOrderByWithRelationInput[]; take?: number }) {
  return prisma.product.findMany({ where: { AND: [sellableAt(branchId), where] }, orderBy: opts.orderBy, take: opts.take, select: CARD(branchId) });
}

export function findProductDetail(branchId: string, id: string) {
  return prisma.product.findFirst({
    where: { AND: [sellableAt(branchId), { id }] },
    select: {
      ...CARD(branchId),
      productImages: { orderBy: { sortOrder: 'asc' }, select: { url: true, altText: true } },
      productCategories: { where: { category: visibleCategory }, take: 1, select: { category: { select: { ...CATEGORY, parent: { select: { color: true } } } } } },
      description: true,
      size: true,
      soldByWeight: true,
      weightChoicesG: true,
      specialDiscountEligible: true,
      productCutOptions: { where: { cutOption: { isActive: true } }, select: { cutOption: { select: { id: true, name: true, feeCents: true, feeType: true } } } },
    },
  });
}
