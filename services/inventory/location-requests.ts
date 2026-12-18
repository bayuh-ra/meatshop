// Requests from a location (branches.type 'storage', label only: nobody there uses the app). The requesting branch
// prints a paper form, then records what arrived: each product sent becomes a new lot at the branch (transfer_in,
// no cost). The location's own stock is never touched. Spec: docs/superpowers/specs/2026-12-18-location-requests-design.md
import type { SessionUser } from '../../lib/auth/session';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import { manilaToday } from '../../lib/manila-date';
import { canAccessBranch } from '../../lib/rbac/branch';
import {
  findBranchProductsByProduct,
  findTransfer,
  lockTransfer,
  setTransferLineBatches,
  updateTransfer,
} from '../../prisma/helper/inventory';
import { receiveFromLocationSchema, toCountedUnits, type ReceiveFromLocationInput } from '../../schema/inventory';
import type { TransferStatus } from '../../types/inventory';
import { invalid, notFound } from '../access/shared';
import { addStock } from './stock';

const TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 };

export async function receiveFromLocation(
  actor: SessionUser,
  id: string,
  input: ReceiveFromLocationInput,
): Promise<{ id: string; status: TransferStatus }> {
  const t = await findTransfer(id);
  if (!t) throw notFound('Transfer');
  if (t.fromBranch.type !== 'storage') throw invalid('lines', `${t.fromBranch.name} sends this transfer; receive it once it is sent`);
  if (!canAccessBranch(actor, t.toBranch.id)) throw new HttpError(403, 'FORBIDDEN', `Only ${t.toBranch.name} can receive this transfer`);

  const { lines } = receiveFromLocationSchema.parse(input);
  const byLine = new Map(lines.map((l, i) => [l.lineId, { ...l, i }]));
  if (byLine.size !== t.lines.length || t.lines.some((l) => !byLine.has(l.id))) throw invalid('lines', 'Enter an amount for every product');

  const today = manilaToday();
  const fields: Record<string, string[]> = {};
  const arrived = t.lines.flatMap((l) => {
    const e = byLine.get(l.id)!;
    let quantity = 0;
    try {
      quantity = toCountedUnits(l.branchProduct.product.unit, e.quantity);
    } catch (err) {
      fields[`lines.${e.i}.quantity`] = [(err as Error).message];
    }
    if (quantity > 0 && !e.expiryDate) fields[`lines.${e.i}.expiryDate`] = ['Enter the expiry date'];
    else if (quantity > 0 && e.expiryDate! < today) fields[`lines.${e.i}.expiryDate`] = ['Expiry date is in the past'];
    return [{ lineId: l.id, productId: l.branchProduct.product.id, quantity, expiryDate: e.expiryDate ?? '', batchCode: e.batchCode }];
  });
  if (Object.keys(fields).length) throw new HttpError(400, 'VALIDATION', 'Check the highlighted products', fields);
  if (!arrived.some((a) => a.quantity > 0)) throw invalid('lines', 'Nothing arrived? Cancel the request instead.');

  return prisma.$transaction(async (tx) => {
    const locked = await lockTransfer(tx, id);
    if (!locked) throw notFound('Transfer');
    if (locked.status !== 'requested')
      throw new HttpError(409, 'TRANSFER_STATUS', `This request is already ${locked.status}. Refresh the page.`);

    // The branch must still sell every product that arrived.
    const sent = arrived.filter((a) => a.quantity > 0);
    const dest = new Map(
      (
        await findBranchProductsByProduct(
          t.toBranch.id,
          sent.map((a) => a.productId),
          tx,
        )
      ).map((p) => [p.productId, p.id]),
    );
    if (sent.some((a) => !dest.has(a.productId))) throw invalid('lines', `Not sold at ${t.toBranch.name}`);

    // Lock order: branch products sorted by id, like every multi-product stock change.
    const ordered = sent
      .map((a) => ({ ...a, branchProductId: dest.get(a.productId)! }))
      .sort((a, b) => (a.branchProductId < b.branchProductId ? -1 : 1));
    for (const a of ordered) {
      await addStock(tx, {
        branchProductId: a.branchProductId,
        quantity: a.quantity,
        expiryDate: a.expiryDate,
        batchCode: a.batchCode ?? null,
        type: 'transfer_in',
        userId: actor.id,
        reason: `Transfer ${t.number} from ${t.fromBranch.name}`,
        refs: { transferId: id },
      });
    }
    // The line keeps the amount requested; what arrived is kept as its batches (none = not sent).
    for (const a of arrived) {
      await setTransferLineBatches(
        tx,
        a.lineId,
        a.quantity > 0 ? [{ quantity: a.quantity, expiryDate: a.expiryDate, ...(a.batchCode ? { batchCode: a.batchCode } : {}) }] : [],
      );
    }
    await updateTransfer(tx, id, { status: 'received', receivedById: actor.id, receivedAt: new Date() });
    return { id, status: 'received' as const };
  }, TX_OPTIONS);
}
