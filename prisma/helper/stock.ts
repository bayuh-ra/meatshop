// Stock-ledger queries that run inside the caller's transaction: row locks, batch changes, movements.
// No default client here on purpose: stock only changes inside a transaction (services/inventory/stock.ts).
import { Prisma } from '../generated/client';
import type { MovementType, ProductUnit } from '../generated/enums';

type Tx = Prisma.TransactionClient;

/** A 'YYYY-MM-DD' date as the Date Prisma stores in a `date` column. */
export const toDbDate = (d: string) => new Date(`${d}T00:00:00Z`);
/** A `date` column value back to 'YYYY-MM-DD'. */
export const fromDbDate = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Locks the branch product row so concurrent stock changes of one product run one after another,
 * even when it has no batch yet. Returns its branch, product name and unit, or null when it does not exist.
 * FOR NO KEY UPDATE, not FOR UPDATE: it still makes stock changes of one product wait for each other, but it
 * does not conflict with the KEY SHARE lock Postgres takes when another transaction inserts a row that points
 * at this branch product (a receiving line, transfer line, count line or movement). FOR UPDATE did, and two
 * transactions doing that in opposite orders deadlocked.
 */
export async function lockBranchProduct(tx: Tx, branchProductId: string): Promise<{ id: string; branchId: string; name: string; unit: ProductUnit } | null> {
  const rows = await tx.$queryRaw<{ id: string; branch_id: string; name: string; unit: ProductUnit }[]>(Prisma.sql`
    SELECT bp.id, bp.branch_id, p.name, p.unit::text AS unit
    FROM branch_products bp JOIN products p ON p.id = bp.product_id
    WHERE bp.id = ${branchProductId}::uuid
    FOR NO KEY UPDATE OF bp`);
  const r = rows[0];
  return r ? { id: r.id, branchId: r.branch_id, name: r.name, unit: r.unit } : null;
}

export type LockedBatch = { id: string; quantity: number; expiryDate: string };

/** Non-expired batches with stock, earliest expiry first (FEFO), locked (FOR NO KEY UPDATE: only quantity changes). */
export async function lockSellableBatches(tx: Tx, branchProductId: string, today: string): Promise<LockedBatch[]> {
  const rows = await tx.$queryRaw<{ id: string; quantity: number; expiry_date: Date }[]>(Prisma.sql`
    SELECT id, quantity, expiry_date FROM inventory_batches
    WHERE branch_product_id = ${branchProductId}::uuid AND quantity > 0 AND expiry_date >= ${today}::date
    ORDER BY expiry_date, received_at
    FOR NO KEY UPDATE`);
  return rows.map((r) => ({ id: r.id, quantity: r.quantity, expiryDate: fromDbDate(r.expiry_date) }));
}

/** Expired batches that still hold stock, locked (FOR NO KEY UPDATE: only quantity changes). */
export async function lockExpiredBatches(tx: Tx, branchProductId: string, today: string): Promise<LockedBatch[]> {
  const rows = await tx.$queryRaw<{ id: string; quantity: number; expiry_date: Date }[]>(Prisma.sql`
    SELECT id, quantity, expiry_date FROM inventory_batches
    WHERE branch_product_id = ${branchProductId}::uuid AND quantity > 0 AND expiry_date < ${today}::date
    ORDER BY expiry_date, received_at
    FOR NO KEY UPDATE`);
  return rows.map((r) => ({ id: r.id, quantity: r.quantity, expiryDate: fromDbDate(r.expiry_date) }));
}

/**
 * The latest-expiring non-expired batch (expiry date on or after today), locked (FOR NO KEY UPDATE); null when none.
 * Empty batches count too: stock found in a count goes back into the newest batch still in date.
 */
export async function lockLatestOpenBatch(tx: Tx, branchProductId: string, today: string): Promise<LockedBatch | null> {
  const rows = await tx.$queryRaw<{ id: string; quantity: number; expiry_date: Date }[]>(Prisma.sql`
    SELECT id, quantity, expiry_date FROM inventory_batches
    WHERE branch_product_id = ${branchProductId}::uuid AND expiry_date >= ${today}::date
    ORDER BY expiry_date DESC, received_at DESC
    LIMIT 1
    FOR NO KEY UPDATE`);
  const r = rows[0];
  return r ? { id: r.id, quantity: r.quantity, expiryDate: fromDbDate(r.expiry_date) } : null;
}

export function incrementBatch(tx: Tx, id: string, by: number) {
  return tx.inventoryBatch.update({ where: { id }, data: { quantity: { increment: by } }, select: { id: true } });
}

export function decrementBatch(tx: Tx, id: string, by: number) {
  return tx.inventoryBatch.update({ where: { id }, data: { quantity: { decrement: by } }, select: { id: true } });
}

export function insertBatch(
  tx: Tx,
  data: { branchProductId: string; quantity: number; expiryDate: string; batchCode?: string | null; unitCostCents?: number | null; receivingLineId?: string | null },
) {
  return tx.inventoryBatch.create({
    data: {
      branchProductId: data.branchProductId,
      initialQuantity: data.quantity,
      quantity: data.quantity,
      expiryDate: toDbDate(data.expiryDate),
      receivedAt: new Date(),
      batchCode: data.batchCode ?? null,
      unitCostCents: data.unitCostCents ?? null,
      receivingLineId: data.receivingLineId ?? null,
    },
    select: { id: true },
  });
}

export type MovementRecord = {
  branchProductId: string;
  batchId: string | null;
  type: MovementType;
  /** Signed: + in, − out. */
  quantity: number;
  reason?: string | null;
  userId: string;
  receivingId?: string | null;
  physicalCountId?: string | null;
  transferId?: string | null;
};

/** Appends rows to the stock ledger. The ledger is never updated or deleted. */
export async function insertMovements(tx: Tx, rows: MovementRecord[]): Promise<void> {
  if (!rows.length) return;
  await tx.inventoryMovement.createMany({
    data: rows.map((r) => ({
      branchProductId: r.branchProductId,
      batchId: r.batchId,
      type: r.type,
      quantity: r.quantity,
      reason: r.reason ?? null,
      userId: r.userId,
      receivingId: r.receivingId ?? null,
      physicalCountId: r.physicalCountId ?? null,
      transferId: r.transferId ?? null,
    })),
  });
}
