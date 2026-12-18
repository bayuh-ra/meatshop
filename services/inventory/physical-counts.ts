// Inventory → Physical count. "Start count" snapshots expected = on hand (non-expired) for every product of the
// branch; staff type counted quantities (blank = not counted yet); "Complete" turns each difference into a
// count_correction movement through the stock core (spec §6). One in-progress count per branch.
//
// Accepted behaviour: expected is the snapshot at start. A sale between start and complete does not change it,
// and the correction (counted − expected) is applied to the stock as it is when the count completes.
import type { SessionUser } from '../../lib/auth/session';
import { actorLabel } from '../../lib/actor-label';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import { manilaToday } from '../../lib/manila-date';
import { waitingMessage } from '../../lib/receiving-approval';
import { qtyCostCents } from '../../lib/product-costs';
import { canAccessBranch } from '../../lib/rbac/branch';
import type { Prisma } from '../../prisma/generated/client';
import { invalid, notFound } from '../access/shared';
import {
  findAwaitingSuppliers,
  findBranchCode,
  findCount,
  findCountBranch,
  findCountLines,
  findCountProducts,
  findCountSnapshot,
  findCounts,
  findInProgressCount,
  insertCount,
  lockCount,
  lockCountStart,
  markCountCompleted,
  updateCountLine,
} from '../../prisma/helper/inventory';
import { fromDbDate, toDbDate } from '../../prisma/helper/stock';
import { formatQty, toCountedUnits, type CountLineInput } from '../../schema/inventory';
import type { CountDetail, CountRow } from '../../types/inventory';
import { otherBranchRead, otherBranchWrite } from './levels';
import { addStock, expiredQty, takeStock, topUpLatestBatch } from './stock';

type Tx = Prisma.TransactionClient;

/** Most counts the list returns (newest first). */
export const COUNTS_LIMIT = 100;
/** Completing touches every product with a difference; allow a slow link. */
const TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 };

const alreadyRunning = () => new HttpError(409, 'COUNT_IN_PROGRESS', 'A count is already in progress at this branch');
const completed = () => new HttpError(409, 'COUNT_COMPLETED', "This count is completed and can't be changed");

/** Category, unit and cost by branch product. The last delivery's cost wins over the one typed on the product. */
async function countProducts(branchId: string) {
  const rows = await findCountProducts(branchId);
  return new Map(
    rows.map((r) => {
      const category = r.product.productCategories[0]?.category;
      return [
        r.id,
        {
          unit: r.product.unit,
          categoryName: category?.parent?.name ?? category?.name ?? 'No category',
          unitCostCents: r.inventoryBatches[0]?.unitCostCents ?? r.product.costPriceCents,
        },
      ];
    }),
  );
}

/** `seeCost` is false for people who may not see product costs. */
export async function listCounts(actor: SessionUser, branchId: string, seeCost: boolean): Promise<{ counts: CountRow[] }> {
  if (!canAccessBranch(actor, branchId)) throw otherBranchRead();
  const [rows, products] = await Promise.all([findCounts(branchId, COUNTS_LIMIT), countProducts(branchId)]);
  return {
    counts: rows.map((c) => {
      const done = c.physicalCountLines.filter((l) => l.countedQty !== null);
      return {
        id: c.id,
        status: c.status,
        startedAt: c.startedAt.toISOString(),
        completedAt: c.completedAt?.toISOString() ?? null,
        countedByName: actorLabel(c.countedBy),
        lineCount: c.physicalCountLines.length,
        countedCount: done.length,
        differenceCount: done.filter((l) => l.countedQty !== l.expectedQty).length,
        label: countLabel(done.map((l) => products.get(l.branchProductId)?.categoryName ?? 'No category'), done.length === c.physicalCountLines.length),
        differenceCents: seeCost
          ? done.reduce((sum, l) => {
              const p = products.get(l.branchProductId);
              return p?.unitCostCents == null ? sum : sum + qtyCostCents(p.unit, l.countedQty! - l.expectedQty, p.unitCostCents);
            }, 0)
          : null,
      };
    }),
  };
}

function countLabel(categories: string[], isComplete: boolean): string {
  const names = new Set(categories);
  if (isComplete) return 'All products';
  return names.size === 1 ? [...names][0] : 'Several categories';
}

/** Finds the count's branch and checks the user may see (or change) it. */
async function countBranch(actor: SessionUser, id: string, write: boolean): Promise<string> {
  const c = await findCountBranch(id);
  if (!c) throw notFound('Count');
  if (!canAccessBranch(actor, c.branchId)) throw write ? otherBranchWrite() : otherBranchRead();
  return c.branchId;
}

export async function getCount(actor: SessionUser, id: string, seeCost: boolean): Promise<CountDetail> {
  const branchId = await countBranch(actor, id, false);
  const today = manilaToday();
  const [c, products] = await Promise.all([findCount(id, toDbDate(today)), countProducts(branchId)]);
  if (!c) throw notFound('Count');
  return {
    id: c.id,
    branchId: c.branchId,
    status: c.status,
    startedAt: c.startedAt.toISOString(),
    completedAt: c.completedAt?.toISOString() ?? null,
    countedByName: actorLabel(c.countedBy),
    lines: c.physicalCountLines.map((l) => ({
      branchProductId: l.branchProductId,
      sku: l.branchProduct.product.sku,
      barcode: l.branchProduct.product.barcode,
      name: l.branchProduct.product.name,
      photoUrl: l.branchProduct.product.productImages[0]?.url ?? null,
      categoryName: products.get(l.branchProductId)?.categoryName ?? 'No category',
      unitCostCents: seeCost ? (products.get(l.branchProductId)?.unitCostCents ?? null) : null,
      unit: l.branchProduct.product.unit,
      expectedQty: l.expectedQty,
      countedQty: l.countedQty,
      expiredQty: expiredQty(l.branchProduct.inventoryBatches, today),
      hasOpenBatch: l.branchProduct.inventoryBatches.some((b) => fromDbDate(b.expiryDate) >= today),
      expiryDate: l.expiryDate ? fromDbDate(l.expiryDate) : null,
    })),
  };
}

/** Starts a count: one line per branch product, expected = non-expired on hand now. 409 when one is running. */
export async function startCount(actor: SessionUser, branchId: string): Promise<{ id: string }> {
  if (!canAccessBranch(actor, branchId)) throw otherBranchWrite();
  if (!(await findBranchCode(branchId))) throw invalid('branchId', 'This branch was not found');
  const today = toDbDate(manilaToday());
  return prisma.$transaction(async (tx) => {
    await lockCountStart(tx, branchId);
    if (await findInProgressCount(tx, branchId)) throw alreadyRunning();
    // Waiting goods are on the shelf but not in stock: counting them now would add them twice once approved.
    const waiting = await findAwaitingSuppliers(tx, branchId);
    if (waiting.length) throw new HttpError(409, 'DELIVERIES_WAITING', waitingMessage(waiting));
    const products = await findCountSnapshot(tx, branchId, today);
    if (!products.length) throw invalid('branchId', 'This branch has no products to count');
    return insertCount(tx, {
      branchId,
      countedById: actor.id,
      lines: products.map((p) => ({ branchProductId: p.id, expectedQty: p.inventoryBatches.reduce((s, b) => s + b.quantity, 0) })),
    });
  }, TX_OPTIONS);
}

type Line = Awaited<ReturnType<typeof findCountLines>>[number];

/**
 * Locks an in-progress count and saves the typed quantities (and, when sent, each line's expiry date for a new
 * batch). Returns every line with the new values.
 */
async function lockAndSave(tx: Tx, id: string, input: CountLineInput[]): Promise<Line[]> {
  const c = await lockCount(tx, id);
  if (!c) throw notFound('Count');
  if (c.status !== 'in_progress') throw completed();
  const lines = await findCountLines(tx, id);
  const byId = new Map(lines.map((l) => [l.branchProductId, l]));
  for (const [i, l] of input.entries()) {
    const line = byId.get(l.branchProductId);
    if (!line) throw invalid(`lines.${i}.branchProductId`, 'This product is not in this count');
    let qty: number | null = null;
    if (l.counted !== null) {
      try {
        qty = toCountedUnits(line.branchProduct.product.unit, l.counted);
      } catch (err) {
        throw invalid(`lines.${i}.counted`, `${line.branchProduct.product.name}: ${(err as Error).message}`);
      }
    }
    const expiry = l.expiryDate ? toDbDate(l.expiryDate) : undefined;
    const expiryChanged = expiry !== undefined && expiry.getTime() !== line.expiryDate?.getTime();
    if (qty === line.countedQty && !expiryChanged) continue;
    await updateCountLine(tx, id, l.branchProductId, { countedQty: qty, ...(expiryChanged ? { expiryDate: expiry } : {}) });
    line.countedQty = qty;
    if (expiryChanged) line.expiryDate = expiry;
  }
  return lines;
}

/** Saves counted quantities (null = not counted yet) and line expiry dates. 409 once the count is completed. */
export async function saveCountLines(actor: SessionUser, id: string, input: CountLineInput[]): Promise<{ id: string }> {
  await countBranch(actor, id, true);
  await prisma.$transaction((tx) => lockAndSave(tx, id, input), TX_OPTIONS);
  return { id };
}

/**
 * Completes a count. `input` (optional) carries the last typed quantities and, for stock found where no batch
 * is in date, the new batch's expiry date; it is saved in the same transaction (a line's saved expiry date is
 * used when none is sent). Lines not counted keep their stock; at least one must be counted.
 * Lower than expected → count_correction out by FEFO; higher → into the latest-expiring non-expired batch,
 * else a new batch (400 "Enter an expiry date" without one). Products are processed in branchProductId order,
 * the lock order every multi-product stock change uses, so two transactions never deadlock.
 */
export async function completeCount(actor: SessionUser, id: string, input: CountLineInput[]): Promise<{ id: string; corrections: number }> {
  await countBranch(actor, id, true);
  const today = manilaToday();

  return prisma.$transaction(async (tx) => {
    const lines = await lockAndSave(tx, id, input);
    const counted = lines.filter((l) => l.countedQty !== null);
    if (!counted.length) throw invalid('lines', 'Count at least one product first');

    let corrections = 0;
    const sorted = counted.sort((a, b) => (a.branchProductId < b.branchProductId ? -1 : a.branchProductId > b.branchProductId ? 1 : 0));
    for (const l of sorted) {
      const countedQty = l.countedQty!;
      const diff = countedQty - l.expectedQty;
      if (diff === 0) continue;
      const { unit } = l.branchProduct.product;
      const base = {
        branchProductId: l.branchProductId, quantity: Math.abs(diff), type: 'count_correction' as const, userId: actor.id,
        reason: `Physical count: counted ${formatQty(unit, countedQty)}, expected ${formatQty(unit, l.expectedQty)}`,
        refs: { physicalCountId: id },
      };
      if (diff < 0) {
        await takeStock(tx, base);
      } else if (!(await topUpLatestBatch(tx, base))) {
        const field = `lines.${l.branchProductId}.expiryDate`;
        const expiryDate = l.expiryDate ? fromDbDate(l.expiryDate) : undefined;
        if (!expiryDate) throw invalid(field, 'Enter an expiry date');
        if (expiryDate < today) throw invalid(field, 'Expiry date is in the past');
        await addStock(tx, { ...base, expiryDate });
      }
      corrections++;
    }
    await markCountCompleted(tx, id);
    return { id, corrections };
  }, TX_OPTIONS);
}
