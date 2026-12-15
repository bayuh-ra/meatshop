// Inventory → Transfers: stock moved between branches (spec §6 tab 5, migration §7).
//
// - Send: the sending branch creates it and it is dispatched at once (stock leaves by FEFO, transfer_out).
// - Request: the receiving branch asks; the sending branch Dispatches or Declines (cancelled).
// - Receive: the receiving branch confirms; stock arrives as new batches with the same expiry dates as the batches
//   that left (transfer_in), even when that date has passed on the way (shown as expired, not refused).
// - A dispatched transfer can't be cancelled; no partial receipt (Ruling 6).
//
// Who may act: the sending side sends, dispatches and declines; the receiving side requests and receives.
// Branch staff act only for their own branch; Admins act for any branch. The destination must sell the product
// (checked when the transfer is made and again on dispatch and receive).
// Locks: the transfer row first (SELECT … FOR UPDATE), then branch products sorted by id (the order every
// multi-product stock change uses; lines are also inserted in that order), so two actions on one transfer never
// both run and nothing deadlocks.
import type { SessionUser } from '../../lib/auth/session';
import { actorLabel } from '../../lib/actor-label';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import { manilaToday } from '../../lib/manila-date';
import { canAccessBranch } from '../../lib/rbac/branch';
import type { Prisma } from '../../prisma/generated/client';
import { invalid, notFound } from '../access/shared';
import {
  countTransfersWithPrefix,
  findBranchProductsByProduct,
  findTransferBranchOptions,
  findTransferBranches,
  findTransferForAction,
  findTransferLines,
  findTransfers,
  insertTransfer,
  lockTransfer,
  lockTransferNumbers,
  setTransferLineBatches,
  updateTransfer,
} from '../../prisma/helper/inventory';
import { toBaseUnits, type TransferInput } from '../../schema/inventory';
import type { TransferAction, TransferBranch, TransferRow, TransferStatus } from '../../types/inventory';
import { TRANSFER_STATUS_LABEL } from '../../types/inventory';
import { otherBranchRead } from './levels';
import { addStock, takeStock } from './stock';

type Tx = Prisma.TransactionClient;

/** Most transfers the list returns (newest first). */
export const TRANSFERS_LIMIT = 200;
/** A transfer may touch up to 100 products; allow a slow link. */
const TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 };

/** One source batch a line took, kept so the receiver gets the same expiry dates. */
type SentBatch = { quantity: number; expiryDate: string };

const notSoldAt = (field: string, branchName: string) => invalid(field, `Not sold at ${branchName}`);
const onlyBranch = (branchName: string, what: string) => new HttpError(403, 'FORBIDDEN', `Only ${branchName} can ${what} this transfer`);
const wrongStatus = (status: TransferStatus, action: TransferAction) =>
  new HttpError(
    409,
    'TRANSFER_STATUS',
    action === 'decline' && status === 'dispatched'
      ? "A dispatched transfer can't be cancelled"
      : `This transfer is already ${TRANSFER_STATUS_LABEL[status].toLowerCase()}. Refresh the page.`,
  );

const byId = <T extends { branchProductId: string }>(a: T, b: T) => (a.branchProductId < b.branchProductId ? -1 : a.branchProductId > b.branchProductId ? 1 : 0);

export async function listTransfers(actor: SessionUser, branchId: string): Promise<{ transfers: TransferRow[]; branches: TransferBranch[] }> {
  if (!canAccessBranch(actor, branchId)) throw otherBranchRead();
  const [rows, branches] = await Promise.all([findTransfers(branchId, TRANSFERS_LIMIT), findTransferBranchOptions()]);
  return {
    transfers: rows.map((t) => ({
      id: t.id,
      number: t.number,
      status: t.status,
      fromBranch: t.fromBranch,
      toBranch: t.toBranch,
      note: t.note,
      createdAt: t.createdAt.toISOString(),
      requestedByName: t.requestedBy ? actorLabel(t.requestedBy) : null,
      dispatchedAt: t.dispatchedAt?.toISOString() ?? null,
      dispatchedByName: t.dispatchedBy ? actorLabel(t.dispatchedBy) : null,
      receivedAt: t.receivedAt?.toISOString() ?? null,
      receivedByName: t.receivedBy ? actorLabel(t.receivedBy) : null,
      cancelledAt: t.cancelledAt?.toISOString() ?? null,
      cancelledByName: t.cancelledBy ? actorLabel(t.cancelledBy) : null,
      lines: t.lines.map(({ quantity, branchProduct: { product: p } }) => ({ productId: p.id, sku: p.sku, name: p.name, unit: p.unit, quantity })),
    })),
    branches,
  };
}

/** Takes each line's stock out of the sending branch (FEFO) and keeps the batches taken on the line. */
async function dispatchLines(
  tx: Tx,
  t: { id: string; number: string; toName: string },
  lines: { id: string; branchProductId: string; quantity: number }[],
  userId: string,
) {
  for (const l of [...lines].sort(byId)) {
    const taken = await takeStock(tx, {
      branchProductId: l.branchProductId, quantity: l.quantity, type: 'transfer_out', userId,
      reason: `Transfer ${t.number} to ${t.toName}`, refs: { transferId: t.id },
    });
    await setTransferLineBatches(tx, l.id, taken.map((b) => ({ quantity: b.quantity, expiryDate: b.expiryDate })));
  }
}

/**
 * Makes a transfer. Send: the sending branch's staff (or an Admin); dispatched at once. Request: the receiving
 * branch's staff (or an Admin); waits for the sending branch. Number: TRF-<sending branch code>-<YYYYMMDD Manila>-<seq>.
 */
export async function createTransfer(actor: SessionUser, input: TransferInput): Promise<{ id: string; number: string; status: TransferStatus }> {
  if (input.fromBranchId === input.toBranchId) throw invalid('toBranchId', 'Pick a different branch');
  const own = input.mode === 'send' ? input.fromBranchId : input.toBranchId;
  if (!canAccessBranch(actor, own)) throw new HttpError(403, 'FORBIDDEN', 'You can only change your own branch');

  const branches = await findTransferBranches([input.fromBranchId, input.toBranchId]);
  const from = branches.find((b) => b.id === input.fromBranchId);
  const to = branches.find((b) => b.id === input.toBranchId);
  if (!from || from.status === 'closed') throw invalid('fromBranchId', 'Pick an open branch');
  if (!to || to.status === 'closed') throw invalid('toBranchId', 'Pick an open branch');

  const productIds = input.lines.map((l) => l.productId);
  const [fromProducts, toProducts] = await Promise.all([
    findBranchProductsByProduct(from.id, productIds),
    findBranchProductsByProduct(to.id, productIds),
  ]);
  const fromBy = new Map(fromProducts.map((p) => [p.productId, p]));
  const toBy = new Set(toProducts.map((p) => p.productId));
  const lines = input.lines.map((l, i) => {
    const bp = fromBy.get(l.productId);
    if (!bp) throw notSoldAt(`lines.${i}.productId`, from.name);
    if (!toBy.has(l.productId)) throw notSoldAt(`lines.${i}.productId`, to.name);
    try {
      return { branchProductId: bp.id, quantity: toBaseUnits(bp.product.unit, l.quantity) };
    } catch (err) {
      throw invalid(`lines.${i}.quantity`, `${bp.product.name}: ${(err as Error).message}`);
    }
  }).sort(byId); // inserted in lock order (see the header)

  const prefix = `TRF-${from.code}-${manilaToday().replaceAll('-', '')}-`;
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await lockTransferNumbers(tx, from.id);
    const seq = (await countTransfersWithPrefix(tx, prefix)) + 1;
    const send = input.mode === 'send';
    const t = await insertTransfer(tx, {
      number: `${prefix}${String(seq).padStart(4, '0')}`,
      fromBranchId: from.id,
      toBranchId: to.id,
      status: send ? 'dispatched' : 'requested',
      note: input.note ?? null,
      requestedById: send ? null : actor.id,
      requestedAt: send ? null : now,
      lines,
    });
    if (send) {
      await dispatchLines(tx, { id: t.id, number: t.number, toName: to.name }, t.lines, actor.id);
      await updateTransfer(tx, t.id, { dispatchedById: actor.id, dispatchedAt: now });
    }
    return { id: t.id, number: t.number, status: send ? 'dispatched' : 'requested' };
  }, TX_OPTIONS);
}

/**
 * Dispatch or decline (sending branch, while requested) or receive (receiving branch, while dispatched).
 * 409 when the transfer is no longer in the state the action needs, e.g. a second dispatch of the same transfer.
 */
export async function actOnTransfer(actor: SessionUser, id: string, action: TransferAction): Promise<{ id: string; status: TransferStatus }> {
  const found = await findTransferForAction(id);
  if (!found) throw notFound('Transfer');
  const side = action === 'receive' ? found.toBranch : found.fromBranch;
  if (!canAccessBranch(actor, side.id)) throw onlyBranch(side.name, action);

  return prisma.$transaction(async (tx) => {
    const locked = await lockTransfer(tx, id);
    if (!locked) throw notFound('Transfer');
    const need: TransferStatus = action === 'receive' ? 'dispatched' : 'requested';
    if (locked.status !== need) throw wrongStatus(locked.status, action);
    // Re-read the lines under the lock: their batches may have been written by the action that ran just before.
    // Number and branches never change, so the read before the lock is used for those.
    const t = { ...found, lines: await findTransferLines(tx, id) };
    const now = new Date();

    if (action === 'decline') {
      await updateTransfer(tx, id, { status: 'cancelled', cancelledById: actor.id, cancelledAt: now });
      return { id, status: 'cancelled' as const };
    }

    // The destination must still sell every product.
    const dest = new Map(
      (await findBranchProductsByProduct(t.toBranch.id, t.lines.map((l) => l.branchProduct.productId), tx)).map((p) => [p.productId, p.id]),
    );
    const missing = t.lines.find((l) => !dest.has(l.branchProduct.productId));
    if (missing) throw invalid('lines', `Not sold at ${t.toBranch.name}`);

    if (action === 'dispatch') {
      await dispatchLines(tx, { id, number: t.number, toName: t.toBranch.name }, t.lines, actor.id);
      await updateTransfer(tx, id, { status: 'dispatched', dispatchedById: actor.id, dispatchedAt: now });
      return { id, status: 'dispatched' as const };
    }

    const arriving = t.lines.map((l) => ({ branchProductId: dest.get(l.branchProduct.productId)!, batches: (l.batches ?? []) as SentBatch[] }));
    for (const l of arriving.sort(byId)) {
      for (const b of l.batches) {
        await addStock(tx, {
          branchProductId: l.branchProductId, quantity: b.quantity, expiryDate: b.expiryDate, type: 'transfer_in', userId: actor.id,
          reason: `Transfer ${t.number} from ${t.fromBranch.name}`, refs: { transferId: id },
        });
      }
    }
    await updateTransfer(tx, id, { status: 'received', receivedById: actor.id, receivedAt: now });
    return { id, status: 'received' as const };
  }, TX_OPTIONS);
}
