// Inventory → Stock levels: on hand per product, batches, adjust, write off expired, reorder point.
// Stock changes go through the core in ./stock.ts; the movement ledger is the record (no audit_logs).
import type { SessionUser } from '../../lib/auth/session';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import { manilaToday } from '../../lib/manila-date';
import { branchWhere, canAccessBranch } from '../../lib/rbac/branch';
import { invalid } from '../access/shared';
import {
  findBatches,
  findBranchProduct,
  findInventoryBranches,
  findStockRows,
  updateReorderPoint,
} from '../../prisma/helper/inventory';
import { fromDbDate } from '../../prisma/helper/stock';
import type { ProductUnit } from '../../prisma/generated/enums';
import { toBaseUnits, type AdjustInput, type ReorderPointInput, type WriteOffInput } from '../../schema/inventory';
import type { BatchRow, InventoryBranch, StockRow } from '../../types/inventory';
import { addStock, expiredQty, onHand, stockStatus, takeStock, writeOffExpiredBatches } from './stock';

export const otherBranchRead = () => new HttpError(403, 'FORBIDDEN', 'You can only see your own branch');
export const otherBranchWrite = () => new HttpError(403, 'FORBIDDEN', 'You can only change your own branch');
const gone = () => new HttpError(404, 'NOT_FOUND', 'This product was not found. Refresh the page.');

/** Branches the user may pick; own-branch staff get only theirs. */
export async function listInventoryBranches(actor: SessionUser): Promise<InventoryBranch[]> {
  return findInventoryBranches(branchWhere(actor).branchId ?? null);
}

/** The branch to show when none is picked: the first active one, else the first. */
export function defaultBranchId(branches: InventoryBranch[]): string | null {
  return (branches.find((b) => b.status === 'active') ?? branches[0])?.id ?? null;
}

export async function listStockLevels(actor: SessionUser, branchId: string): Promise<StockRow[]> {
  if (!canAccessBranch(actor, branchId)) throw otherBranchRead();
  const today = manilaToday();
  const rows = await findStockRows(branchId);
  return rows.map((r) => {
    const on = onHand(r.inventoryBatches, today);
    const expired = expiredQty(r.inventoryBatches, today);
    return {
      branchProductId: r.id,
      productId: r.product.id,
      sku: r.product.sku,
      barcode: r.product.barcode,
      name: r.product.name,
      photoUrl: r.product.productImages[0]?.url ?? null,
      categoryName: r.product.productCategories[0]?.category.name ?? null,
      unit: r.product.unit,
      onHand: on,
      expiredQty: expired,
      reorderPoint: r.reorderPoint,
      statuses: stockStatus({ onHand: on, reorderPoint: r.reorderPoint, expiredQty: expired }),
    };
  });
}

/** Loads a branch product and checks the user may read (or change) its branch. */
async function branchProductFor(actor: SessionUser, branchProductId: string, write: boolean) {
  const bp = await findBranchProduct(branchProductId);
  if (!bp) throw gone();
  if (!canAccessBranch(actor, bp.branchId)) throw write ? otherBranchWrite() : otherBranchRead();
  return bp;
}

export async function listBatches(actor: SessionUser, branchProductId: string): Promise<BatchRow[]> {
  await branchProductFor(actor, branchProductId, false);
  const today = manilaToday();
  return (await findBatches(branchProductId)).map((b) => {
    const expiryDate = fromDbDate(b.expiryDate);
    return { id: b.id, batchCode: b.batchCode, receivedAt: b.receivedAt.toISOString(), expiryDate, quantity: b.quantity, expired: expiryDate < today };
  });
}

/** A typed quantity in the product's unit → base units, or 400 on that field. */
function parseQty(unit: ProductUnit, field: string, value: string): number {
  try {
    return toBaseUnits(unit, value);
  } catch (err) {
    throw invalid(field, (err as Error).message);
  }
}

/** Adds stock as a new batch (needs an expiry date) or takes it out earliest-expiry first. */
export async function adjustStock(actor: SessionUser, input: AdjustInput): Promise<{ branchProductId: string }> {
  const bp = await branchProductFor(actor, input.branchProductId, true);
  const quantity = parseQty(bp.product.unit, 'quantity', input.quantity);
  if (input.direction === 'add') {
    if (!input.expiryDate) throw invalid('expiryDate', 'Enter the expiry date');
    if (input.expiryDate < manilaToday()) throw invalid('expiryDate', 'This date has passed');
    if (input.reasonType !== 'adjustment') throw invalid('reasonType', 'Wastage can only remove stock');
  }
  await prisma.$transaction(async (tx) => {
    const common = { branchProductId: bp.id, quantity, type: input.reasonType, reason: input.note, userId: actor.id };
    if (input.direction === 'add') await addStock(tx, { ...common, expiryDate: input.expiryDate! });
    else await takeStock(tx, common);
  });
  return { branchProductId: bp.id };
}

/** Writes off every expired batch of one product. 400 when nothing has expired. */
export async function writeOffExpired(actor: SessionUser, input: WriteOffInput): Promise<{ quantity: number }> {
  const bp = await branchProductFor(actor, input.branchProductId, true);
  const r = await prisma.$transaction((tx) => writeOffExpiredBatches(tx, { branchProductId: bp.id, userId: actor.id }));
  if (r.quantity === 0) throw new HttpError(400, 'NOTHING_EXPIRED', 'Nothing has expired for this product.');
  return r;
}

/** Sets the reorder point, typed in the product's unit ("0" clears it). */
export async function setReorderPoint(actor: SessionUser, input: ReorderPointInput): Promise<{ branchProductId: string }> {
  const bp = await branchProductFor(actor, input.branchProductId, true);
  const zero = /^0+(\.0+)?$/.test(input.reorderPoint.trim());
  const reorderPoint = zero ? 0 : parseQty(bp.product.unit, 'reorderPoint', input.reorderPoint);
  await updateReorderPoint(bp.id, reorderPoint, actor.id);
  return { branchProductId: bp.id };
}
