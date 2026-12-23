// Read-only lookups for the price quote: which cart products can be sold here and how much stock they have.
import { prisma } from '../../lib/db';
import { manilaToday } from '../../lib/manila-date';
import { sellableAt } from './shop';
import { toDbDate } from './stock';

/** The given products that are sellable at the branch, with the cuts each one offers. */
export function findSellableProducts(branchId: string, productIds: string[]) {
  return prisma.product.findMany({
    where: { AND: [sellableAt(branchId), { id: { in: productIds } }] },
    select: {
      id: true,
      name: true,
      soldByWeight: true,
      weightChoicesG: true,
      size: true,
      unit: true,
      productImages: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } },
      productCutOptions: { where: { cutOption: { isActive: true } }, select: { cutOptionId: true, cutOption: { select: { name: true } } } },
    },
  });
}

/** Sellable stock per product at the branch, in base units (the rule takeStock applies: not expired). */
export async function findOnHand(branchId: string, productIds: string[]): Promise<Map<string, number>> {
  const rows = await prisma.branchProduct.findMany({
    where: { branchId, productId: { in: productIds } },
    select: {
      productId: true,
      inventoryBatches: { where: { quantity: { gt: 0 }, expiryDate: { gte: toDbDate(manilaToday()) } }, select: { quantity: true } },
    },
  });
  return new Map(rows.map((r) => [r.productId, r.inventoryBatches.reduce((sum, b) => sum + b.quantity, 0)]));
}
