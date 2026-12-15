// Price Lists: per-branch prices, bulk changes and the changed-prices list.
// The webapp owns prices (Bea, 2026-12-15); staff retype changes into the iBS POS from the history tab.
// Every change writes one audit_logs row per branch product (prisma/helper/pricing.ts).
import type { SessionUser } from '../lib/auth/session';
import { actorLabel } from '../lib/actor-label';
import { prisma } from '../lib/db';
import { HttpError } from '../lib/http';
import { manilaDayRange } from '../lib/manila-date';
import { branchWhere, canAccessBranch } from '../lib/rbac/branch';
import {
  findBranchPrice,
  findBranchProductLabels,
  findBranchProductsByIds,
  findBranchProductsForBulk,
  findCategoryWithChildren,
  findPriceBranches,
  findBranchProductIds,
  findPriceChanges,
  findProductsForPricing,
  recordPriceChanges,
  updatePriceIfUnchanged,
  type PriceChangeRecord,
} from '../prisma/helper/pricing';
import { computeBulkPrice, MAX_PRICE_CENTS, MIN_PRICE_CENTS, type BulkApplyInput, type BulkInput, type HistoryQuery, type SetPricesInput } from '../schema/pricing';
import type { BulkLine, PriceChange, PriceGrid, PriceRow } from '../types/pricing';

export const HISTORY_LIMIT = 2000;

const priceChanged = () => new HttpError(409, 'PRICE_CHANGED', 'Someone changed this price. Refresh the page.');
const otherBranch = () => new HttpError(403, 'FORBIDDEN', 'You can only change your own branch');
const gone = () => new HttpError(404, 'NOT_FOUND', 'This product was not found. Refresh the page.');

const byBranchProduct = <T extends { branchProductId: string }>(a: T, b: T) =>
  a.branchProductId < b.branchProductId ? -1 : a.branchProductId > b.branchProductId ? 1 : 0;

/** The one branch an own-branch user is limited to; null = every branch. */
function onlyBranch(actor: SessionUser): string | null {
  return branchWhere(actor).branchId ?? null;
}

async function visibleBranches(actor: SessionUser) {
  return findPriceBranches(onlyBranch(actor));
}

export async function listPriceGrid(actor: SessionUser): Promise<PriceGrid> {
  const branches = await visibleBranches(actor);
  const products = await findProductsForPricing(branches.map((b) => b.id));
  const rows: PriceRow[] = products.map((p) => ({
    productId: p.id,
    sku: p.sku,
    name: p.name,
    categoryId: p.productCategories[0]?.category.id ?? null,
    categoryName: p.productCategories[0]?.category.name ?? null,
    isActive: p.isActive,
    unit: p.unit,
    prices: Object.fromEntries(p.branchProducts.map((b) => [b.branchId, { branchProductId: b.id, priceCents: b.priceCents }])),
  }));
  return { branches, rows };
}

/** Changes one product's price at one or more branches. Each price must still be the old one the user saw. */
export async function setPrices(actor: SessionUser, input: SetPricesInput): Promise<{ changed: number }> {
  if (input.prices.some((p) => !canAccessBranch(actor, p.branchId))) throw otherBranch();
  return prisma.$transaction(async (tx) => {
    const changes: (PriceChangeRecord & { oldCents: number })[] = [];
    for (const p of input.prices) {
      if (p.newCents === p.oldCents) continue; // not edited: no check, no audit row
      const row = await findBranchPrice(input.productId, p.branchId, tx);
      if (!row) throw gone();
      changes.push({ branchProductId: row.id, branchId: p.branchId, oldCents: p.oldCents, newCents: p.newCents });
    }
    // Rows are updated in branchProductId order, like every multi-row change, so two saves never deadlock.
    changes.sort(byBranchProduct);
    for (const c of changes) {
      if (!(await updatePriceIfUnchanged(c.branchProductId, c.oldCents, c.newCents, actor.id, tx))) throw priceChanged();
    }
    await recordPriceChanges(tx, actor.id, changes);
    return { changed: changes.length };
  });
}

/** What a bulk change would do. Rows whose price would not change are left out. */
export async function bulkPreview(actor: SessionUser, input: BulkInput): Promise<BulkLine[]> {
  if (input.branchId && !canAccessBranch(actor, input.branchId)) throw otherBranch();
  const visible = (await visibleBranches(actor)).map((b) => b.id);
  const branchIds = input.branchId ? visible.filter((id) => id === input.branchId) : visible;
  const categoryIds = input.categoryId ? await findCategoryWithChildren(input.categoryId) : null;
  const rows = await findBranchProductsForBulk(branchIds, categoryIds);
  return rows.flatMap((r) => {
    const newCents = computeBulkPrice(r.priceCents, input);
    if (newCents === r.priceCents) return [];
    const error = newCents < MIN_PRICE_CENTS ? 'Below ₱0.01' : newCents > MAX_PRICE_CENTS ? 'Above ₱1,000,000.00' : null;
    return [{
      branchProductId: r.id, productId: r.product.id, sku: r.product.sku, name: r.product.name,
      branchId: r.branchId, branchName: r.branch.name, oldCents: r.priceCents, newCents, error,
    }];
  });
}

/** Saves a previewed bulk change: every line or none. */
export async function bulkApply(actor: SessionUser, input: BulkApplyInput): Promise<{ changed: number }> {
  return prisma.$transaction(async (tx) => {
    const rows = await findBranchProductsByIds(input.lines.map((l) => l.branchProductId), tx);
    const branchOf = new Map(rows.map((r) => [r.id, r.branchId]));
    if (rows.length !== input.lines.length) throw gone();
    if (rows.some((r) => !canAccessBranch(actor, r.branchId))) throw otherBranch();
    const changes: PriceChangeRecord[] = [];
    // Rows are updated in branchProductId order, like every multi-row change, so two saves never deadlock.
    for (const l of [...input.lines].sort(byBranchProduct)) {
      if (l.newCents === l.oldCents) continue;
      if (!(await updatePriceIfUnchanged(l.branchProductId, l.oldCents, l.newCents, actor.id, tx))) throw priceChanged();
      changes.push({ branchProductId: l.branchProductId, branchId: branchOf.get(l.branchProductId)!, oldCents: l.oldCents, newCents: l.newCents });
    }
    await recordPriceChanges(tx, actor.id, changes);
    return { changed: changes.length };
  }, { timeout: 60_000 });
}

const centsOf = (v: unknown): number | null => {
  const c = (v as { priceCents?: unknown } | null)?.priceCents;
  return typeof c === 'number' ? c : null;
};

/** Every price change in the Manila date range, newest first, for the branches the user can see. */
export async function listPriceHistory(actor: SessionUser, q: HistoryQuery): Promise<PriceChange[]> {
  if (q.branchId && !canAccessBranch(actor, q.branchId)) throw new HttpError(403, 'FORBIDDEN', 'You can only see your own branch');
  const own = onlyBranch(actor);
  const branchId = q.branchId ?? own ?? undefined;
  const logs = await findPriceChanges({ createdAt: manilaDayRange(q.from, q.to), ...(branchId ? { branchId } : {}) }, HISTORY_LIMIT);
  return toPriceChanges(logs);
}

/** Price changes of one product, newest first. `branchId` limits it to one branch. */
export async function priceChangesOf(productId: string, branchId: string | undefined, limit: number): Promise<PriceChange[]> {
  const ids = await findBranchProductIds(productId, branchId);
  return ids.length ? toPriceChanges(await findPriceChanges({ entityId: { in: ids } }, limit)) : [];
}

async function toPriceChanges(logs: Awaited<ReturnType<typeof findPriceChanges>>): Promise<PriceChange[]> {
  const ids = [...new Set(logs.flatMap((l) => (l.entityId ? [l.entityId] : [])))];
  const labelOf = new Map((await findBranchProductLabels(ids)).map((b) => [b.id, b.product]));
  return logs.map((l) => {
    const p = l.entityId ? labelOf.get(l.entityId) : undefined;
    return {
      id: l.id,
      at: l.createdAt.toISOString(),
      productId: p?.id ?? null,
      sku: p?.sku ?? null,
      productName: p?.name ?? null,
      branchId: l.branchId,
      branchName: l.branch?.name ?? null,
      oldCents: centsOf(l.oldValues),
      newCents: centsOf(l.newValues),
      byName: actorLabel(l.user),
    };
  });
}
