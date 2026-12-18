// Inventory → Receiving: stock arriving from a supplier. One save posts the receiving, its lines, one batch
// per line and one `receiving` movement per line, all in one transaction (no approval step, spec §6).
import type { SessionUser } from '../../lib/auth/session';
import { actorLabel } from '../../lib/actor-label';
import { prisma } from '../../lib/db';
import { canAccessBranch } from '../../lib/rbac/branch';
import { invalid } from '../access/shared';
import { TX_OPTIONS } from '../branches';
import {
  countReceivingsWithPrefix,
  findActiveSuppliers,
  findBranchCode,
  findBranchProductsOf,
  findReceivings,
  findSupplierStatus,
  insertReceiving,
  insertReceivingLine,
  lockReceivingNumbers,
} from '../../prisma/helper/inventory';
import { toDbDate } from '../../prisma/helper/stock';
import { toBaseUnits, toCents, type ReceiveInput } from '../../schema/inventory';
import type { ReceivingRow, ReceivingSupplier } from '../../types/inventory';
import { otherBranchRead, otherBranchWrite } from './levels';
import { addStock } from './stock';

/** Most receivings the list returns (newest first). */
export const RECEIVINGS_LIMIT = 200;

/** The Manila calendar date of an instant, 'YYYY-MM-DD'. */
const manilaDate = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

/** Line cost in cents: weighed stock is stored in grams but costed per kg. */
const lineCostCents = (unit: string, quantity: number, unitCostCents: number) => Math.round((quantity * unitCostCents) / (unit === 'kg' ? 1000 : 1));

export async function listReceivings(actor: SessionUser, branchId: string): Promise<{ receivings: ReceivingRow[]; suppliers: ReceivingSupplier[] }> {
  if (!canAccessBranch(actor, branchId)) throw otherBranchRead();
  const [rows, suppliers] = await Promise.all([findReceivings(branchId, RECEIVINGS_LIMIT), findActiveSuppliers()]);
  return {
    receivings: rows.map((r) => ({
      id: r.id,
      number: r.number,
      receivedAt: r.receivedAt.toISOString(),
      supplierName: r.supplier?.name ?? null,
      receiptNo: r.receiptNo,
      note: r.note,
      lineCount: r.receivingLines.length,
      totalCents: r.receivingLines.reduce((s, l) => s + lineCostCents(l.branchProduct.product.unit, l.quantity, l.unitCostCents), 0),
      receivedByName: actorLabel(r.receivedBy),
    })),
    suppliers,
  };
}

/** Suppliers the Receive stock page can pick. */
export const listActiveSuppliers = (): Promise<ReceivingSupplier[]> => findActiveSuppliers();

/** Posts a receiving. Number: RCV-<branch code>-<YYYYMMDD Manila date received>-<4-digit sequence>. */
export async function receiveStock(actor: SessionUser, input: ReceiveInput): Promise<{ id: string; number: string }> {
  if (!canAccessBranch(actor, input.branchId)) throw otherBranchWrite();
  const branch = await findBranchCode(input.branchId);
  if (!branch) throw invalid('branchId', 'This branch was not found');
  if (input.supplierId) {
    const s = await findSupplierStatus(input.supplierId);
    if (s?.status !== 'active') throw invalid('supplierId', 'Pick an active supplier');
  }

  const products = new Map((await findBranchProductsOf(input.branchId, input.lines.map((l) => l.branchProductId))).map((p) => [p.id, p.product.unit]));
  const receivedAt = new Date(input.receivedAt);
  const receivedDay = manilaDate(receivedAt);
  const lines = input.lines.map((l, i) => {
    const unit = products.get(l.branchProductId);
    if (!unit) throw invalid(`lines.${i}.branchProductId`, 'This product is not at this branch');
    let quantity: number;
    try {
      quantity = toBaseUnits(unit, l.quantity);
    } catch (err) {
      throw invalid(`lines.${i}.quantity`, (err as Error).message);
    }
    if (l.expiryDate < receivedDay) throw invalid(`lines.${i}.expiryDate`, 'Expiry date is in the past');
    return { ...l, quantity, unitCostCents: toCents(l.unitCost) };
  });

  const prefix = `RCV-${branch.code}-${receivedDay.replaceAll('-', '')}-`;

  return prisma.$transaction(async (tx) => {
    await lockReceivingNumbers(tx, input.branchId);
    const seq = (await countReceivingsWithPrefix(tx, input.branchId, prefix)) + 1;
    const receiving = await insertReceiving(tx, {
      number: `${prefix}${String(seq).padStart(4, '0')}`,
      branchId: input.branchId,
      supplierId: input.supplierId ?? null,
      receiptNo: input.receiptNo,
      receivedById: actor.id,
      receivedAt,
      note: input.note ?? null,
    });
    // Lines are inserted and stocked in branchProductId order, the order every multi-product stock change
    // uses (counts, transfers), so a receiving never locks products in the opposite order to another save.
    const sorted = [...lines].sort((a, b) => (a.branchProductId < b.branchProductId ? -1 : a.branchProductId > b.branchProductId ? 1 : 0));
    for (const l of sorted) {
      const row = await insertReceivingLine(tx, {
        receivingId: receiving.id, branchProductId: l.branchProductId, quantity: l.quantity,
        unitCostCents: l.unitCostCents, batchCode: l.batchCode ?? null, expiryDate: toDbDate(l.expiryDate),
      });
      await addStock(tx, {
        branchProductId: l.branchProductId, quantity: l.quantity, expiryDate: l.expiryDate, batchCode: l.batchCode ?? null,
        unitCostCents: l.unitCostCents, type: 'receiving', userId: actor.id, receivingLineId: row.id, refs: { receivingId: receiving.id },
      });
    }
    return receiving;
  }, TX_OPTIONS);
}
