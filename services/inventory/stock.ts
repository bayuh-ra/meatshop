// Stock core: every change to stock goes through takeStock / addStock (or writeOffExpiredBatches),
// inside the caller's transaction. Used by adjustments, receiving, physical counts and transfers.
//
// Rules (spec §6, TECH-STACK §8.7):
// - On hand = sum of non-expired batches (expiry date on or after today, Asia/Manila).
// - Stock leaves from the earliest-expiring non-expired batch first (FEFO). The branch product row and
//   its batches are locked (SELECT … FOR NO KEY UPDATE), so two takers never both pass the check. Never negative.
// - Every change writes inventory_movements (signed quantity) in the same transaction.
import type { Prisma } from '../../prisma/generated/client';
import type { MovementType } from '../../prisma/generated/enums';
import { HttpError } from '../../lib/http';
import { manilaToday } from '../../lib/manila-date';
import { formatQty } from '../../schema/inventory';
import type { StockStatus } from '../../types/inventory';
import {
  decrementBatch,
  fromDbDate,
  incrementBatch,
  insertBatch,
  insertMovements,
  lockBranchProduct,
  lockExpiredBatches,
  lockLatestOpenBatch,
  lockSellableBatches,
} from '../../prisma/helper/stock';

type Tx = Prisma.TransactionClient;

/** What a stock movement points back to (saved on inventory_movements). */
export type StockRefs = { receivingId?: string; physicalCountId?: string; transferId?: string };

export type TakeStockInput = {
  branchProductId: string;
  /** Base units (grams for kg products), > 0. */
  quantity: number;
  type: MovementType;
  reason?: string | null;
  userId: string;
  refs?: StockRefs;
};

export type AddStockInput = {
  branchProductId: string;
  /** Base units (grams for kg products), > 0. */
  quantity: number;
  /** 'YYYY-MM-DD' */
  expiryDate: string;
  batchCode?: string | null;
  unitCostCents?: number | null;
  type: MovementType;
  reason?: string | null;
  userId: string;
  receivingLineId?: string | null;
  refs?: StockRefs;
};

/** One batch a takeStock call drew from. expiryDate is 'YYYY-MM-DD'. */
export type TakenBatch = { batchId: string; quantity: number; expiryDate: string };

type BatchQty = { quantity: number; expiryDate: Date | string };

const dateOf = (d: Date | string) => (typeof d === 'string' ? d : fromDbDate(d));

/** Sellable stock: batches expiring today or later. `today` is 'YYYY-MM-DD' (Manila). */
export function onHand(batches: BatchQty[], today: string): number {
  return batches.reduce((sum, b) => (dateOf(b.expiryDate) >= today ? sum + b.quantity : sum), 0);
}

/** Stock in batches whose expiry date is before today. */
export function expiredQty(batches: BatchQty[], today: string): number {
  return batches.reduce((sum, b) => (dateOf(b.expiryDate) < today ? sum + b.quantity : sum), 0);
}

/** In stock / Low / Out, plus Expired when expired stock is still on the shelf. */
export function stockStatus({ onHand, reorderPoint, expiredQty }: { onHand: number; reorderPoint: number; expiredQty: number }): StockStatus[] {
  const main: StockStatus = onHand <= 0 ? 'out' : onHand <= reorderPoint ? 'low' : 'in_stock';
  return expiredQty > 0 ? [main, 'expired'] : [main];
}

const refColumns = (refs?: StockRefs) => ({
  receivingId: refs?.receivingId ?? null,
  physicalCountId: refs?.physicalCountId ?? null,
  transferId: refs?.transferId ?? null,
});

function assertQuantity(quantity: number) {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new HttpError(400, 'VALIDATION', 'Enter a quantity above 0', { quantity: ['Enter a quantity above 0'] });
}

const productGone = () => new HttpError(404, 'NOT_FOUND', 'This product was not found at this branch. Refresh the page.');

/**
 * Takes `quantity` out, earliest-expiring non-expired batch first. Writes one movement (negative) per
 * batch touched. 409 NOT_ENOUGH_STOCK "<product name>: only X left" when on hand is short; nothing changes then.
 */
export async function takeStock(tx: Tx, input: TakeStockInput): Promise<TakenBatch[]> {
  assertQuantity(input.quantity);
  const bp = await lockBranchProduct(tx, input.branchProductId);
  if (!bp) throw productGone();
  const batches = await lockSellableBatches(tx, input.branchProductId, manilaToday());
  const available = batches.reduce((s, b) => s + b.quantity, 0);
  if (available < input.quantity) throw new HttpError(409, 'NOT_ENOUGH_STOCK', `${bp.name}: only ${formatQty(bp.unit, available)} left`);

  const taken: TakenBatch[] = [];
  let left = input.quantity;
  for (const b of batches) {
    if (left === 0) break;
    const take = Math.min(left, b.quantity);
    await decrementBatch(tx, b.id, take);
    taken.push({ batchId: b.id, quantity: take, expiryDate: b.expiryDate });
    left -= take;
  }
  await insertMovements(
    tx,
    taken.map((t) => ({
      branchProductId: input.branchProductId, batchId: t.batchId, type: input.type, quantity: -t.quantity,
      reason: input.reason ?? null, userId: input.userId, ...refColumns(input.refs),
    })),
  );
  return taken;
}

/** Puts stock in as a new batch and writes one positive movement. */
export async function addStock(tx: Tx, input: AddStockInput): Promise<{ batchId: string }> {
  assertQuantity(input.quantity);
  const bp = await lockBranchProduct(tx, input.branchProductId);
  if (!bp) throw productGone();
  const batch = await insertBatch(tx, {
    branchProductId: input.branchProductId, quantity: input.quantity, expiryDate: input.expiryDate,
    batchCode: input.batchCode, unitCostCents: input.unitCostCents, receivingLineId: input.receivingLineId,
  });
  await insertMovements(tx, [{
    branchProductId: input.branchProductId, batchId: batch.id, type: input.type, quantity: input.quantity,
    reason: input.reason ?? null, userId: input.userId, ...refColumns(input.refs),
  }]);
  return { batchId: batch.id };
}

/**
 * Puts `quantity` back into the latest-expiring non-expired batch and writes one positive movement.
 * Locks the branch product, then the batch (same order as takeStock). Returns null, changing nothing,
 * when the product has no batch in date; the caller then uses addStock with an expiry date.
 */
export async function topUpLatestBatch(tx: Tx, input: TakeStockInput): Promise<{ batchId: string } | null> {
  assertQuantity(input.quantity);
  const bp = await lockBranchProduct(tx, input.branchProductId);
  if (!bp) throw productGone();
  const batch = await lockLatestOpenBatch(tx, input.branchProductId, manilaToday());
  if (!batch) return null;
  await incrementBatch(tx, batch.id, input.quantity);
  await insertMovements(tx, [{
    branchProductId: input.branchProductId, batchId: batch.id, type: input.type, quantity: input.quantity,
    reason: input.reason ?? null, userId: input.userId, ...refColumns(input.refs),
  }]);
  return { batchId: batch.id };
}

/** Empties every expired batch of the product (expiry_write_off movements). Returns the quantity written off. */
export async function writeOffExpiredBatches(tx: Tx, input: { branchProductId: string; userId: string }): Promise<{ quantity: number }> {
  const bp = await lockBranchProduct(tx, input.branchProductId);
  if (!bp) throw productGone();
  const batches = await lockExpiredBatches(tx, input.branchProductId, manilaToday());
  for (const b of batches) await decrementBatch(tx, b.id, b.quantity);
  await insertMovements(
    tx,
    batches.map((b) => ({
      branchProductId: input.branchProductId, batchId: b.id, type: 'expiry_write_off' as const, quantity: -b.quantity,
      reason: `Expired ${b.expiryDate}`, userId: input.userId,
    })),
  );
  return { quantity: batches.reduce((s, b) => s + b.quantity, 0) };
}
