// Refunds staff hand back themselves (cash or manual transfer; no gateway). The API gates with
// requirePermission('orders', …); this service checks the branch and the order, caps the money and writes the
// refund, the order's refunded total, any restock, the event and the audit row under the order's row lock.
import { prisma } from '../lib/db';
import type { SessionUser } from '../lib/auth/session';
import type { Prisma } from '../prisma/generated/client';
import { canAccessBranch } from '../lib/rbac/branch';
import { canRefundOrder, canRestockOrder, isRestockable, refundLines } from '../lib/orders/refunds';
import { findOrderById, lockOrderStatus, restoreRefundedStockRow, writeOrderAudit } from '../prisma/helper/order';
import { refundSchema, type RefundInput } from '../schema/refund';
import { invalid, notFound } from './access/shared';

const peso = (cents: number) => `₱${(cents / 100).toFixed(2)}`;

const refundInclude = {
  refundItems: { orderBy: { id: 'asc' } },
  createdBy: { select: { name: true } },
} satisfies Prisma.RefundInclude;
export type RefundRow = Prisma.RefundGetPayload<{ include: typeof refundInclude }>;

/** Another branch's order looks the same as a missing one. */
async function branchOrder(actor: SessionUser, orderId: string) {
  const order = await findOrderById(orderId);
  if (!order || !canAccessBranch(actor, order.branchId)) throw notFound('Order');
  return order;
}

export async function listOrderRefunds(actor: SessionUser, orderId: string): Promise<RefundRow[]> {
  await branchOrder(actor, orderId);
  return prisma.refund.findMany({ where: { orderId }, include: refundInclude, orderBy: { id: 'asc' } });
}

/** The refund already saved under this key, when it is the same refund being sent again. */
function replayed(existing: RefundRow, orderId: string, input: RefundInput): RefundRow {
  const same = existing.orderId === orderId && existing.kind === input.kind
    && (input.amountCents === undefined || input.amountCents === existing.amountCents);
  if (!same) throw invalid('idempotencyKey', 'A refund was already saved from this form. Refresh the page and check it');
  return existing;
}

export async function createRefund(actor: SessionUser, orderId: string, input: unknown): Promise<RefundRow> {
  const parsed = refundSchema.safeParse(input);
  if (!parsed.success) throw invalid('refund', parsed.error.issues[0]?.message ?? 'Invalid refund');
  const data = parsed.data;
  const order = await branchOrder(actor, orderId);

  return prisma.$transaction(async (tx) => {
    const status = await lockOrderStatus(tx, orderId);
    if (!status) throw notFound('Order');

    // Everything below is read after the lock, so another staff member's saved refund is counted.
    const existing = await tx.refund.findUnique({ where: { idempotencyKey: data.idempotencyKey }, include: refundInclude });
    if (existing) return replayed(existing, orderId, data);

    const current = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { orderItems: { orderBy: { id: 'asc' } }, refunds: { where: { status: 'completed' }, include: { refundItems: true } } },
    });
    if (!canRefundOrder(current)) throw invalid('status', 'Only a delivered or collected order, or a paid order that was cancelled, can be refunded');
    if (data.restock && !canRestockOrder(status)) throw invalid('restock', 'The stock of a cancelled order is already back. Turn restock off');

    // cap refunds at cash due (amountDue), not gross total — matters once wallet credit applies
    const left = current.amountDueCents - current.refundedCents;
    if (left <= 0) throw invalid('amountCents', 'This order is already fully refunded');
    const amountCents = data.kind === 'full' ? left : data.amountCents!;
    if (data.kind === 'full' && data.amountCents !== undefined && data.amountCents !== left) {
      throw invalid('amountCents', `The amount left to refund is now ${peso(left)}. Check it and try again`);
    }
    if (amountCents > left) throw invalid('amountCents', `Only ${peso(left)} is left to refund`);

    const lines = refundLines(current.orderItems, current.refunds);
    const restocked: typeof current.orderItems = [];
    const rows: { orderItemId: string; amountCents: number; restock: boolean; quantity?: number; weightG?: number }[] = [];
    const addRow = (item: (typeof current.orderItems)[number], cents: number, restock: boolean) => {
      if (restock) restocked.push(item);
      rows.push({
        orderItemId: item.id, amountCents: cents, restock,
        ...(restock && { quantity: item.quantity, weightG: item.soldByWeight ? (item.estWeightG ?? undefined) : undefined }),
      });
    };

    if (data.kind === 'partial') {
      for (const wanted of data.items ?? []) {
        const line = lines.find((l) => l.item.id === wanted.orderItemId);
        if (!line) throw invalid('items', 'An item is not on this order');
        const { item, remainingCents } = line;
        if (wanted.amountCents > remainingCents) {
          throw invalid('items', remainingCents > 0
            ? `Only ${peso(remainingCents)} of ${item.productName} is left to refund`
            : `There is nothing left to refund on ${item.productName}`);
        }
        const restock = data.restock && isRestockable(item.pickStatus) && !line.restocked;
        // Stock moves by the whole line, so the whole line has to be coming back.
        if (restock && wanted.amountCents < remainingCents) {
          throw invalid('restock', `Restocking puts all of ${item.productName} back. Refund the whole line, or turn restock off`);
        }
        addRow(item, wanted.amountCents, restock);
      }
    } else if (data.restock) {
      // Lines refunded in full earlier stay as that refund left them.
      let unallocated = amountCents;
      for (const { item, remainingCents, restocked: done } of lines) {
        if (done || remainingCents <= 0 || !isRestockable(item.pickStatus)) continue;
        const share = Math.min(remainingCents, unallocated);
        unallocated -= share;
        addRow(item, share, true);
      }
    }

    const refund = await tx.refund.create({
      data: {
        orderId,
        idempotencyKey: data.idempotencyKey,
        kind: data.kind,
        amountCents,
        reason: data.reason,
        status: 'completed',
        createdById: actor.id,
        refundItems: { create: rows },
      },
      include: refundInclude,
    });
    const refundedCents = Math.min(current.amountDueCents, current.refundedCents + amountCents);
    await tx.order.update({ where: { id: orderId }, data: { refundedCents } });
    if (restocked.length > 0) await restoreRefundedStockRow(tx, current, restocked, actor.id);

    const back = restocked.length > 0 ? `, back in stock: ${restocked.map((it) => it.productName).join(', ')}` : '';
    const note = `Refunded ${peso(amountCents)} (${data.kind})${back}. Reason: ${data.reason}`;
    await tx.orderEvent.create({ data: { orderId, type: 'refund', userId: actor.id, note } });
    await writeOrderAudit(
      {
        userId: actor.id,
        action: 'refund',
        entityId: orderId,
        branchId: order.branchId,
        detail: `Order ${order.number}: ${note}`,
        oldValues: { refundedCents: current.refundedCents },
        newValues: { refundedCents, refundId: refund.id, kind: data.kind, amountCents, restockedItemIds: restocked.map((it) => it.id) },
      },
      tx,
    );
    return refund;
    // Several stock updates on a remote database can take more than the 5 second default.
  }, { maxWait: 10_000, timeout: 30_000 });
}
