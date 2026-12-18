// A product's rows at each branch (price, online switch), shared by the import, Add product and new branches.
// New rows start offline unless asked otherwise, and the starting price goes into the price history (old price null).
import type { prisma } from '../lib/db';
import { HttpError } from '../lib/http';
import { countProducts, createBranchRows, findOpenLocationIds, findProductLimit, findProductsMissingAtBranch, lockProductImport } from '../prisma/helper/product';
import { recordPriceChanges } from '../prisma/helper/pricing';

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
export type NewBranchRow = { productId: string; branchId: string; priceCents: number; reorderPoint: number; isAvailable?: boolean };

export const noActiveBranch = () => new HttpError(409, 'NO_BRANCH', 'Open a branch first. Prices are saved per branch.');

/** Throws 409 PLAN_LIMIT when the new products would go over the plan. Call after lockProductImport. */
export async function assertWithinLimit(newCount: number, tx: Tx): Promise<void> {
  if (!newCount) return;
  const max = await findProductLimit(tx);
  if (max === null) return;
  const have = await countProducts(tx);
  if (have + newCount > max) {
    const fit = Math.max(0, max - have);
    throw new HttpError(409, 'PLAN_LIMIT', `Plan limit reached: ${max} products. ${fit} of ${newCount} new items fit.`);
  }
}

export async function addBranchRows(rows: NewBranchRow[], actorId: string, tx: Tx): Promise<void> {
  const made = await createBranchRows(rows.map((r) => ({ isAvailable: false, ...r, updatedById: actorId })), tx);
  await recordPriceChanges(tx, actorId, made.map((r) => ({ branchProductId: r.id, branchId: r.branchId, oldCents: null, newCents: r.priceCents })));
}

/** A location's row only holds stock: no price, never online, nothing in the price history. */
const locationRow = (productId: string, branchId: string, actorId: string) => ({ productId, branchId, priceCents: 0, reorderPoint: 0, isAvailable: false, updatedById: actorId });

/** Lets new products be stocked at every open location. */
export async function addLocationRows(productIds: string[], actorId: string, tx: Tx): Promise<void> {
  const locationIds = await findOpenLocationIds(tx);
  await createBranchRows(locationIds.flatMap((branchId) => productIds.map((id) => locationRow(id, branchId, actorId))), tx);
}

/** Gives a newly opened location a row for every product it doesn't have. */
export async function fillLocationProducts(actorId: string, branchId: string, tx: Tx): Promise<void> {
  await lockProductImport(tx);
  const missing = await findProductsMissingAtBranch(branchId, tx);
  await createBranchRows(missing.map((m) => locationRow(m.productId, branchId, actorId)), tx);
}

/** Gives a newly opened branch a row for every product it doesn't have, at the price of the branch with the lowest code. */
export async function fillBranchProducts(actorId: string, branchId: string, tx: Tx): Promise<void> {
  await lockProductImport(tx);
  const missing = await findProductsMissingAtBranch(branchId, tx);
  await addBranchRows(missing.map((m) => ({ ...m, branchId })), actorId, tx);
}
