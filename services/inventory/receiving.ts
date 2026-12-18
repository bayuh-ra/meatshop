// Inventory → Receiving: stock arriving from a supplier. Up to the approval limit a save posts the lines as
// batches and `receiving` movements at once; over it the delivery waits, with no stock, until approved or rejected.
import type { SessionUser } from '../../lib/auth/session';
import { actorLabel } from '../../lib/actor-label';
import { prisma } from '../../lib/db';
import { qtyCostCents } from '../../lib/product-costs';
import { canAccessBranch } from '../../lib/rbac/branch';
import { invalid, notFound } from '../access/shared';
import { HttpError } from '../../lib/http';
import { TX_OPTIONS } from '../branches';
import {
  countReceivingsWithPrefix,
  findActiveSuppliers,
  findBranchCode,
  findBranchProductsOf,
  findInProgressCount,
  findAwaitingReceivings,
  findReceiving,
  findReceivingLinesForPosting,
  findRejectReason,
  findReceivings,
  findSupplierStatus,
  insertReceiving,
  insertReceivingAudit,
  insertReceivingLine,
  lockCountStart,
  lockReceiving,
  lockReceivingNumbers,
  updateReceivingDecision,
} from '../../prisma/helper/inventory';
import { fromDbDate, toDbDate } from '../../prisma/helper/stock';
import { rejectReceivingSchema, toBaseUnits, toCents, type ReceiveInput, type RejectReceivingInput } from '../../schema/inventory';
import type { ReceivingDetail, ReceivingRow, ReceivingStatus, ReceivingSupplier } from '../../types/inventory';
import { needsApproval } from '../../lib/receiving-approval';
import { getApprovalLimitCents } from './approval-limit';
import { otherBranchRead, otherBranchWrite } from './levels';
import { addStock } from './stock';

/** Most receivings the list returns (newest first). */
export const RECEIVINGS_LIMIT = 200;

/** The Manila calendar date of an instant, 'YYYY-MM-DD'. */
const manilaDate = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

type ListedReceiving = Awaited<ReturnType<typeof findReceivings>>[number];

const toRow = (r: ListedReceiving): ReceivingRow => ({
  id: r.id,
  number: r.number,
  receivedAt: r.receivedAt.toISOString(),
  supplierName: r.supplier?.name ?? null,
  receiptNo: r.receiptNo,
  note: r.note,
  lineCount: r.receivingLines.length,
  totalCents: r.receivingLines.reduce((s, l) => s + qtyCostCents(l.branchProduct.product.unit, l.quantity, l.unitCostCents), 0),
  receivedByName: actorLabel(r.receivedBy),
  status: r.status,
  items: r.receivingLines.map((l) => ({ name: l.branchProduct.product.name, quantity: l.quantity, unit: l.branchProduct.product.unit })),
  decidedByName: r.approvedBy ? actorLabel(r.approvedBy) : null,
});

/** The newest 200 deliveries, every waiting one (uncapped), the active suppliers and the current approval limit. */
export async function listReceivings(
  actor: SessionUser,
  branchId: string,
): Promise<{ receivings: ReceivingRow[]; awaiting: ReceivingRow[]; suppliers: ReceivingSupplier[]; limitCents: number }> {
  if (!canAccessBranch(actor, branchId)) throw otherBranchRead();
  const [rows, awaiting, suppliers, limitCents] = await Promise.all([
    findReceivings(branchId, RECEIVINGS_LIMIT),
    findAwaitingReceivings(branchId),
    findActiveSuppliers(),
    getApprovalLimitCents(),
  ]);
  return { receivings: rows.map(toRow), awaiting: awaiting.map(toRow), suppliers, limitCents };
}

/** One receiving with its product lines. Branch staff only see their own branch. */
export async function getReceiving(actor: SessionUser, id: string): Promise<ReceivingDetail> {
  const r = await findReceiving(id);
  if (!r) throw notFound('Receiving');
  if (!canAccessBranch(actor, r.branchId)) throw otherBranchRead();
  const receivedDay = manilaDate(r.receivedAt);
  const lines = r.receivingLines.map((l) => {
    const p = l.branchProduct.product;
    return {
      id: l.id,
      sku: p.sku,
      name: p.name,
      photoUrl: p.productImages[0]?.url ?? null,
      unit: p.unit,
      quantity: l.quantity,
      unitCostCents: l.unitCostCents,
      totalCents: qtyCostCents(p.unit, l.quantity, l.unitCostCents),
      batchCode: l.batchCode,
      expiryDate: fromDbDate(l.expiryDate),
      receivedDay,
    };
  });
  return {
    id: r.id,
    number: r.number,
    receivedAt: r.receivedAt.toISOString(),
    supplierName: r.supplier?.name ?? null,
    receiptNo: r.receiptNo,
    note: r.note,
    lineCount: lines.length,
    totalCents: lines.reduce((s, l) => s + l.totalCents, 0),
    receivedByName: actorLabel(r.receivedBy),
    status: r.status,
    items: lines.map((l) => ({ name: l.name, quantity: l.quantity, unit: l.unit })),
    decidedByName: r.approvedBy ? actorLabel(r.approvedBy) : null,
    lines,
    postedAt: r.inventoryMovements[0]?.createdAt.toISOString() ?? null,
    rejectReason: r.status === 'rejected' ? await findRejectReason(r.id) : null,
  };
}

/** Suppliers the Receive stock page can pick. */
export const listActiveSuppliers = (): Promise<ReceivingSupplier[]> => findActiveSuppliers();

/** Posts a receiving. Number: RCV-<branch code>-<YYYYMMDD Manila date received>-<4-digit sequence>. */
export async function receiveStock(
  actor: SessionUser,
  input: ReceiveInput,
): Promise<{ id: string; number: string; status: ReceivingStatus }> {
  if (!canAccessBranch(actor, input.branchId)) throw otherBranchWrite();
  const branch = await findBranchCode(input.branchId);
  if (!branch) throw invalid('branchId', 'This branch was not found');
  // Older deliveries may have no supplier; every new one needs one.
  if (!input.supplierId) throw invalid('supplierId', 'Pick a supplier');
  const s = await findSupplierStatus(input.supplierId);
  if (s?.status !== 'active') throw invalid('supplierId', 'Pick an active supplier');

  const products = new Map(
    (
      await findBranchProductsOf(
        input.branchId,
        input.lines.map((l) => l.branchProductId),
      )
    ).map((p) => [p.id, p.product.unit]),
  );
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
    return { ...l, quantity, unitCostCents: toCents(l.unitCost), unit };
  });
  // Over the limit the delivery is saved but its stock waits for someone with Inventory → Approve.
  const totalCents = lines.reduce((s, l) => s + qtyCostCents(l.unit, l.quantity, l.unitCostCents), 0);
  const status: ReceivingStatus = needsApproval(totalCents, await getApprovalLimitCents()) ? 'awaiting_approval' : 'posted';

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
      status,
    });
    // Lines are inserted and stocked in branchProductId order, the order every multi-product stock change
    // uses (counts, transfers), so a receiving never locks products in the opposite order to another save.
    const sorted = [...lines].sort((a, b) => (a.branchProductId < b.branchProductId ? -1 : a.branchProductId > b.branchProductId ? 1 : 0));
    for (const l of sorted) {
      const row = await insertReceivingLine(tx, {
        receivingId: receiving.id,
        branchProductId: l.branchProductId,
        quantity: l.quantity,
        unitCostCents: l.unitCostCents,
        batchCode: l.batchCode ?? null,
        expiryDate: toDbDate(l.expiryDate),
      });
      if (status !== 'posted') continue;
      await addStock(tx, {
        branchProductId: l.branchProductId,
        quantity: l.quantity,
        expiryDate: l.expiryDate,
        batchCode: l.batchCode ?? null,
        unitCostCents: l.unitCostCents,
        type: 'receiving',
        userId: actor.id,
        receivingLineId: row.id,
        refs: { receivingId: receiving.id },
      });
    }
    return { ...receiving, status };
  }, TX_OPTIONS);
}

type Locked = NonNullable<Awaited<ReturnType<typeof lockReceiving>>>;

/** Locks the receiving and checks it can still be decided by this actor. */
async function lockAwaiting(tx: Parameters<typeof lockReceiving>[0], actor: SessionUser, id: string): Promise<Locked> {
  const r = await lockReceiving(tx, id);
  if (!r) throw notFound('Receiving');
  if (!canAccessBranch(actor, r.branchId)) throw otherBranchWrite();
  if (r.status !== 'awaiting_approval') throw new HttpError(409, 'CONFLICT', 'Already approved or rejected');
  return r;
}

/** Adds the waiting delivery's stock now. Blocked during a count: the count's expected amounts were taken before this stock. */
export async function approveReceiving(actor: SessionUser, id: string): Promise<{ id: string; status: 'posted' }> {
  return prisma.$transaction(async (tx) => {
    const r = await lockAwaiting(tx, actor, id);
    // Same lock as Start count: a count being started right now finishes first, so the check below sees it.
    await lockCountStart(tx, r.branchId);
    if (await findInProgressCount(tx, r.branchId)) throw new HttpError(409, 'COUNT_IN_PROGRESS', 'Finish the physical count first.');
    for (const l of await findReceivingLinesForPosting(tx, id)) {
      await addStock(tx, {
        branchProductId: l.branchProductId,
        quantity: l.quantity,
        expiryDate: fromDbDate(l.expiryDate),
        batchCode: l.batchCode,
        unitCostCents: l.unitCostCents,
        type: 'receiving',
        userId: actor.id,
        receivingLineId: l.id,
        refs: { receivingId: id },
      });
    }
    await updateReceivingDecision(tx, id, { status: 'posted', approvedById: actor.id });
    return { id, status: 'posted' as const };
  }, TX_OPTIONS);
}

/** Turns the delivery down: no stock is added. The reason goes to the audit log. */
export async function rejectReceiving(
  actor: SessionUser,
  id: string,
  input: RejectReceivingInput,
): Promise<{ id: string; status: 'rejected' }> {
  const { reason } = rejectReceivingSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const r = await lockAwaiting(tx, actor, id);
    await updateReceivingDecision(tx, id, { status: 'rejected', approvedById: actor.id });
    await insertReceivingAudit(tx, { userId: actor.id, branchId: r.branchId, entityId: id, action: 'reject', detail: reason });
    return { id, status: 'rejected' as const };
  }, TX_OPTIONS);
}
