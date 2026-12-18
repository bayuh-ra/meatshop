// Database queries for Inventory. Rules live in services/inventory/*.
// Stock changes (locks, batches, movements) are in ./stock.ts.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';
import { ACTOR_SELECT } from '../../lib/actor-label';

type Db = Prisma.TransactionClient | typeof prisma;

const FIRST_PHOTO = { select: { url: true }, orderBy: { sortOrder: 'asc' as const }, take: 1 };

/** Branches, then locations, shown in the Inventory picker: open or paused, limited to one for own-branch staff. */
export function findInventoryBranches(onlyBranchId: string | null) {
  return prisma.branch.findMany({
    where: { status: { in: ['active', 'paused'] }, ...(onlyBranchId ? { id: onlyBranchId } : {}) },
    select: { id: true, name: true, status: true },
    orderBy: [{ type: 'asc' }, { code: 'asc' }],
  });
}

/** Every product of a branch with its batches that still hold stock. */
export function findStockRows(branchId: string) {
  return prisma.branchProduct.findMany({
    where: { branchId },
    select: {
      id: true,
      reorderPoint: true,
      product: {
        select: {
          id: true,
          sku: true,
          barcode: true,
          name: true,
          unit: true,
          productImages: FIRST_PHOTO,
          productCategories: { select: { category: { select: { name: true } } }, take: 1 },
        },
      },
      inventoryBatches: { where: { quantity: { gt: 0 } }, select: { quantity: true, expiryDate: true } },
    },
    orderBy: { product: { name: 'asc' } },
  });
}

export function findBranchProduct(id: string, db: Db = prisma) {
  return db.branchProduct.findUnique({ where: { id }, select: { id: true, branchId: true, product: { select: { unit: true } } } });
}

export function findBatches(branchProductId: string) {
  return prisma.inventoryBatch.findMany({
    where: { branchProductId, quantity: { gt: 0 } },
    select: { id: true, batchCode: true, receivedAt: true, expiryDate: true, quantity: true },
    orderBy: [{ expiryDate: 'asc' }, { receivedAt: 'asc' }],
  });
}

export function updateReorderPoint(id: string, reorderPoint: number, updatedById: string) {
  return prisma.branchProduct.update({ where: { id }, data: { reorderPoint, updatedById }, select: { id: true } });
}

export function findMovements(where: Prisma.InventoryMovementWhereInput, take: number) {
  return prisma.inventoryMovement.findMany({
    where,
    select: {
      id: true,
      createdAt: true,
      type: true,
      quantity: true,
      reason: true,
      branchProduct: {
        select: {
          branch: { select: { name: true } },
          product: { select: { id: true, sku: true, name: true, unit: true, productImages: FIRST_PHOTO } },
        },
      },
      user: ACTOR_SELECT,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take,
  });
}

// ---- One product ----

/** Batches of a product that still hold stock. */
export function findOpenBatches(branchProduct: { productId: string; branchId?: string }) {
  return prisma.inventoryBatch.findMany({ where: { branchProduct, quantity: { gt: 0 } }, select: { quantity: true, expiryDate: true } });
}

/** Posted delivery lines of a product, oldest delivery first. */
export function findProductDeliveries(branchProduct: { productId: string; branchId?: string }) {
  return prisma.receivingLine.findMany({
    where: { branchProduct, receiving: { status: 'posted' } },
    select: {
      id: true,
      quantity: true,
      unitCostCents: true,
      branchProduct: { select: { branchId: true, branch: { select: { name: true } } } },
      receiving: { select: { number: true, receivedAt: true, supplier: { select: { id: true, name: true } } } },
    },
    orderBy: [{ receiving: { receivedAt: 'asc' } }, { id: 'asc' }],
  });
}

// ---- Receiving ----

export function findReceiving(id: string) {
  return prisma.receiving.findUnique({
    where: { id },
    select: {
      id: true,
      branchId: true,
      number: true,
      receivedAt: true,
      receiptNo: true,
      note: true,
      status: true,
      supplier: { select: { name: true } },
      receivedBy: ACTOR_SELECT,
      approvedBy: ACTOR_SELECT,
      inventoryMovements: { select: { createdAt: true }, orderBy: { createdAt: 'asc' }, take: 1 },
      receivingLines: {
        select: {
          id: true,
          quantity: true,
          unitCostCents: true,
          batchCode: true,
          expiryDate: true,
          branchProduct: { select: { product: { select: { sku: true, name: true, unit: true, productImages: FIRST_PHOTO } } } },
        },
        orderBy: { branchProduct: { product: { name: 'asc' } } },
      },
    },
  });
}

const RECEIVING_ROW_SELECT = {
  id: true,
  number: true,
  receivedAt: true,
  receiptNo: true,
  note: true,
  status: true,
  supplier: { select: { name: true } },
  receivedBy: ACTOR_SELECT,
  approvedBy: ACTOR_SELECT,
  receivingLines: {
    select: { quantity: true, unitCostCents: true, branchProduct: { select: { product: { select: { name: true, unit: true } } } } },
    orderBy: { branchProduct: { product: { name: 'asc' } } },
  },
} satisfies Prisma.ReceivingSelect;

/** The newest `take` receivings of a branch, any status. */
export function findReceivings(branchId: string, take: number) {
  return prisma.receiving.findMany({
    where: { branchId },
    select: RECEIVING_ROW_SELECT,
    orderBy: [{ receivedAt: 'desc' }, { number: 'desc' }],
    take,
  });
}

/** Every delivery of the branch still waiting for approval, oldest first (never capped). */
export function findAwaitingReceivings(branchId: string) {
  return prisma.receiving.findMany({
    where: { branchId, status: 'awaiting_approval' },
    select: RECEIVING_ROW_SELECT,
    orderBy: [{ receivedAt: 'asc' }, { number: 'asc' }],
  });
}

/** The reason given in the latest reject of a receiving (kept in the audit log in stage 1). */
export async function findRejectReason(receivingId: string): Promise<string | null> {
  const row = await prisma.auditLog.findFirst({
    where: { entity: 'receiving', entityId: receivingId, action: 'reject' },
    select: { detail: true },
    orderBy: { createdAt: 'desc' },
  });
  return row?.detail ?? null;
}

export function findActiveSuppliers() {
  return prisma.supplier.findMany({ where: { status: 'active' }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
}

export function findSupplierStatus(id: string, db: Db = prisma) {
  return db.supplier.findUnique({ where: { id }, select: { status: true } });
}

export function findBranchCode(id: string, db: Db = prisma) {
  return db.branch.findUnique({ where: { id }, select: { code: true } });
}

/** The branch products of one branch among `ids`, with their unit. Others are simply missing. */
export function findBranchProductsOf(branchId: string, ids: string[], db: Db = prisma) {
  return db.branchProduct.findMany({ where: { branchId, id: { in: ids } }, select: { id: true, product: { select: { unit: true } } } });
}

/** Holds a per-branch lock until the transaction ends, so two receivings never pick the same number. */
export async function lockReceivingNumbers(tx: Prisma.TransactionClient, branchId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`receiving:${branchId}`}))`;
}

export function countReceivingsWithPrefix(tx: Prisma.TransactionClient, branchId: string, prefix: string) {
  return tx.receiving.count({ where: { branchId, number: { startsWith: prefix } } });
}

export function insertReceiving(
  tx: Prisma.TransactionClient,
  data: {
    number: string;
    branchId: string;
    supplierId: string | null;
    receiptNo: string;
    receivedById: string;
    receivedAt: Date;
    note: string | null;
    status: 'posted' | 'awaiting_approval';
  },
) {
  return tx.receiving.create({ data, select: { id: true, number: true } });
}

export function insertReceivingLine(
  tx: Prisma.TransactionClient,
  data: {
    receivingId: string;
    branchProductId: string;
    quantity: number;
    unitCostCents: number;
    batchCode: string | null;
    expiryDate: Date;
  },
) {
  return tx.receivingLine.create({ data, select: { id: true } });
}

/** Locks one receiving row until the transaction ends, so two decisions on it queue. */
export async function lockReceiving(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.$queryRaw<{ id: string; branch_id: string; status: string }[]>`
    SELECT id, branch_id, status::text AS status FROM receivings WHERE id = ${id}::uuid FOR UPDATE`;
  return rows[0] ? { id: rows[0].id, branchId: rows[0].branch_id, status: rows[0].status } : null;
}

/** The lines of a receiving in branchProductId order, the lock order every multi-product stock change uses. */
export function findReceivingLinesForPosting(tx: Prisma.TransactionClient, receivingId: string) {
  return tx.receivingLine.findMany({
    where: { receivingId },
    select: { id: true, branchProductId: true, quantity: true, unitCostCents: true, batchCode: true, expiryDate: true },
    orderBy: { branchProductId: 'asc' },
  });
}

export function updateReceivingDecision(
  tx: Prisma.TransactionClient,
  id: string,
  data: { status: 'posted' | 'rejected'; approvedById: string },
) {
  return tx.receiving.update({ where: { id }, data, select: { id: true } });
}

/** Keeps who rejected a delivery and why (stage 1 has no reject_reason column). */
export async function insertReceivingAudit(
  tx: Prisma.TransactionClient,
  data: { userId: string; branchId: string; entityId: string; action: 'reject'; detail: string },
) {
  const moduleId = (await tx.module.findUnique({ where: { key: 'inventory' }, select: { id: true } }))?.id ?? null;
  await tx.auditLog.create({ data: { ...data, moduleId, entity: 'receiving' } });
}

/** Supplier names of the branch's deliveries waiting for approval, oldest first ("No supplier" when none was picked). */
export async function findAwaitingSuppliers(tx: Prisma.TransactionClient, branchId: string): Promise<string[]> {
  const rows = await tx.receiving.findMany({
    where: { branchId, status: 'awaiting_approval' },
    select: { supplier: { select: { name: true } } },
    orderBy: [{ receivedAt: 'asc' }, { number: 'asc' }],
  });
  return rows.map((r) => r.supplier?.name ?? 'No supplier');
}

// ---- Physical count ----

/** Holds a per-branch lock until the transaction ends, so two "Start count" never both pass the check. */
export async function lockCountStart(tx: Prisma.TransactionClient, branchId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`count:${branchId}`}))`;
}

export function findInProgressCount(tx: Prisma.TransactionClient, branchId: string) {
  return tx.physicalCount.findFirst({ where: { branchId, status: 'in_progress' }, select: { id: true } });
}

/** Every product of the branch with its non-expired batches that hold stock (for the expected snapshot). */
export function findCountSnapshot(tx: Prisma.TransactionClient, branchId: string, today: Date) {
  return tx.branchProduct.findMany({
    where: { branchId },
    select: { id: true, inventoryBatches: { where: { quantity: { gt: 0 }, expiryDate: { gte: today } }, select: { quantity: true } } },
    orderBy: { id: 'asc' }, // count lines are inserted in lock order (branchProductId)
  });
}

export async function insertCount(
  tx: Prisma.TransactionClient,
  data: { branchId: string; countedById: string; lines: { branchProductId: string; expectedQty: number }[] },
) {
  const count = await tx.physicalCount.create({
    data: { branchId: data.branchId, countedById: data.countedById, status: 'in_progress', startedAt: new Date() },
    select: { id: true },
  });
  if (data.lines.length) {
    // counted_qty stays NULL: not counted yet.
    await tx.physicalCountLine.createMany({ data: data.lines.map((l) => ({ physicalCountId: count.id, ...l })) });
  }
  return count;
}

export function findCounts(branchId: string, take: number) {
  return prisma.physicalCount.findMany({
    where: { branchId },
    select: {
      id: true,
      status: true,
      startedAt: true,
      completedAt: true,
      countedBy: ACTOR_SELECT,
      physicalCountLines: { select: { branchProductId: true, expectedQty: true, countedQty: true } },
    },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    take,
  });
}

/** Category, unit and costs of every product of a branch, to label counts and price their differences. */
export function findCountProducts(branchId: string) {
  return prisma.branchProduct.findMany({
    where: { branchId },
    select: {
      id: true,
      product: {
        select: {
          unit: true,
          costPriceCents: true,
          productCategories: { select: { category: { select: { name: true, parent: { select: { name: true } } } } }, take: 1 },
        },
      },
      inventoryBatches: {
        where: { unitCostCents: { not: null } },
        select: { unitCostCents: true },
        orderBy: { receivedAt: 'desc' },
        take: 1,
      },
    },
  });
}

export function findCountBranch(id: string) {
  return prisma.physicalCount.findUnique({ where: { id }, select: { branchId: true } });
}

/**
 * One count with its lines. Batches returned: every batch still in date (even empty: marks an open batch) and
 * every expired batch that still holds stock (expired quantity shown live next to expected).
 */
export function findCount(id: string, today: Date) {
  return prisma.physicalCount.findUnique({
    where: { id },
    select: {
      id: true,
      branchId: true,
      status: true,
      startedAt: true,
      completedAt: true,
      countedBy: ACTOR_SELECT,
      physicalCountLines: {
        select: {
          branchProductId: true,
          expectedQty: true,
          countedQty: true,
          expiryDate: true,
          branchProduct: {
            select: {
              product: { select: { sku: true, barcode: true, name: true, unit: true, productImages: FIRST_PHOTO } },
              inventoryBatches: {
                where: { OR: [{ expiryDate: { gte: today } }, { quantity: { gt: 0 } }] },
                select: { quantity: true, expiryDate: true },
              },
            },
          },
        },
        orderBy: { branchProduct: { product: { name: 'asc' } } },
      },
    },
  });
}

/** Locks the count row so saving and completing one count run one after another. */
export async function lockCount(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<{ id: string; status: 'in_progress' | 'completed' } | null> {
  const rows = await tx.$queryRaw<{ id: string; status: 'in_progress' | 'completed' }[]>`
    SELECT id, status::text AS status FROM physical_counts WHERE id = ${id}::uuid FOR UPDATE`;
  return rows[0] ?? null;
}

export function findCountLines(tx: Prisma.TransactionClient, physicalCountId: string) {
  return tx.physicalCountLine.findMany({
    where: { physicalCountId },
    select: {
      branchProductId: true,
      expectedQty: true,
      countedQty: true,
      expiryDate: true,
      branchProduct: { select: { product: { select: { name: true, unit: true } } } },
    },
  });
}

/** Saves a line: countedQty null = not counted yet; expiryDate is only changed when given. */
export function updateCountLine(
  tx: Prisma.TransactionClient,
  physicalCountId: string,
  branchProductId: string,
  data: { countedQty: number | null; expiryDate?: Date },
) {
  return tx.physicalCountLine.update({
    where: { physicalCountId_branchProductId: { physicalCountId, branchProductId } },
    data,
    select: { branchProductId: true },
  });
}

export function markCountCompleted(tx: Prisma.TransactionClient, id: string) {
  return tx.physicalCount.update({ where: { id }, data: { status: 'completed', completedAt: new Date() }, select: { id: true } });
}

// ---- Transfers ----

export function findTransferBranches(ids: string[]) {
  return prisma.branch.findMany({ where: { id: { in: ids } }, select: { id: true, code: true, name: true, status: true, type: true } });
}

/** Branches and locations a transfer may go to or come from (open or paused), for the dialog. */
export function findTransferBranchOptions() {
  return prisma.branch.findMany({
    where: { status: { in: ['active', 'paused'] } },
    select: { id: true, name: true, type: true },
    orderBy: [{ type: 'asc' }, { code: 'asc' }],
  });
}

/** The branch products of one branch for these products. Products the branch does not sell are simply missing. */
export function findBranchProductsByProduct(branchId: string, productIds: string[], db: Db = prisma) {
  return db.branchProduct.findMany({
    where: { branchId, productId: { in: productIds } },
    select: { id: true, productId: true, product: { select: { name: true, unit: true } } },
  });
}

/** Holds a per-sending-branch lock until the transaction ends, so two transfers never pick the same number. */
export async function lockTransferNumbers(tx: Prisma.TransactionClient, fromBranchId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`transfer:${fromBranchId}`}))`;
}

export function countTransfersWithPrefix(tx: Prisma.TransactionClient, prefix: string) {
  return tx.stockTransfer.count({ where: { number: { startsWith: prefix } } });
}

export function insertTransfer(
  tx: Prisma.TransactionClient,
  data: {
    number: string;
    fromBranchId: string;
    toBranchId: string;
    status: 'requested' | 'dispatched';
    note: string | null;
    requestedById: string | null;
    requestedAt: Date | null;
    lines: { branchProductId: string; quantity: number }[];
  },
) {
  const { lines, ...transfer } = data;
  return tx.stockTransfer.create({
    data: { ...transfer, lines: { create: lines } },
    select: { id: true, number: true, lines: { select: { id: true, branchProductId: true, quantity: true } } },
  });
}

/** Locks the transfer row so two dispatches / receives of one transfer run one after another. */
export async function lockTransfer(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<{ id: string; status: 'requested' | 'dispatched' | 'received' | 'cancelled' } | null> {
  const rows = await tx.$queryRaw<{ id: string; status: 'requested' | 'dispatched' | 'received' | 'cancelled' }[]>`
    SELECT id, status::text AS status FROM stock_transfers WHERE id = ${id}::uuid FOR UPDATE`;
  return rows[0] ?? null;
}

/** A transfer's number and branches (never change after it is made); read before the transaction. */
export function findTransferForAction(id: string) {
  return prisma.stockTransfer.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      status: true,
      fromBranch: { select: { id: true, name: true, type: true } },
      toBranch: { select: { id: true, name: true, type: true } },
    },
  });
}

/**
 * The lines of a transfer, read inside the transaction after the row lock. One relation chain only
 * (line → branch product): Prisma loads sibling relations with parallel queries, which must not share a
 * transaction connection.
 */
export function findTransferLines(tx: Prisma.TransactionClient, transferId: string) {
  return tx.stockTransferLine.findMany({
    where: { transferId },
    select: { id: true, branchProductId: true, quantity: true, batches: true, branchProduct: { select: { productId: true } } },
  });
}

export function setTransferLineBatches(
  tx: Prisma.TransactionClient,
  lineId: string,
  batches: { quantity: number; expiryDate: string; batchCode?: string }[],
) {
  return tx.stockTransferLine.update({ where: { id: lineId }, data: { batches }, select: { id: true } });
}

export function updateTransfer(tx: Prisma.TransactionClient, id: string, data: Prisma.StockTransferUncheckedUpdateInput) {
  return tx.stockTransfer.update({ where: { id }, data, select: { id: true, status: true } });
}

const TRANSFER_LINE_SELECT = {
  id: true,
  quantity: true,
  batches: true,
  branchProduct: { select: { product: { select: { id: true, sku: true, name: true, unit: true } } } },
} as const;

/** Transfers in or out of a branch, newest first. */
export function findTransfers(branchId: string, take: number) {
  return prisma.stockTransfer.findMany({
    where: { OR: [{ fromBranchId: branchId }, { toBranchId: branchId }] },
    select: {
      id: true,
      number: true,
      status: true,
      note: true,
      createdAt: true,
      dispatchedAt: true,
      receivedAt: true,
      cancelledAt: true,
      fromBranch: { select: { id: true, name: true, type: true } },
      toBranch: { select: { id: true, name: true, type: true } },
      requestedBy: ACTOR_SELECT,
      dispatchedBy: ACTOR_SELECT,
      receivedBy: ACTOR_SELECT,
      cancelledBy: ACTOR_SELECT,
      lines: {
        select: TRANSFER_LINE_SELECT,
        orderBy: { branchProduct: { product: { name: 'asc' } } },
      },
    },
    orderBy: [{ createdAt: 'desc' }, { number: 'desc' }],
    take,
  });
}

/** One transfer with its lines, for the print form and the Receive page. */
export function findTransfer(id: string) {
  return prisma.stockTransfer.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      status: true,
      note: true,
      createdAt: true,
      dispatchedAt: true,
      receivedAt: true,
      cancelledAt: true,
      fromBranch: { select: { id: true, name: true, type: true } },
      toBranch: { select: { id: true, name: true, type: true } },
      requestedBy: ACTOR_SELECT,
      dispatchedBy: ACTOR_SELECT,
      receivedBy: ACTOR_SELECT,
      cancelledBy: ACTOR_SELECT,
      lines: { select: TRANSFER_LINE_SELECT, orderBy: { branchProduct: { product: { name: 'asc' } } } },
    },
  });
}
