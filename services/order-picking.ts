// Item-level picking of a confirmed order. The API gates with requirePermission('orders', 'update'); this service
// checks the branch and the status, saves the line statuses and recomputes the order's money under its row lock.
// It never moves stock or the order status, since a pick can still change: removed lines go back to stock when the
// order is delivered or collected, every line when it is cancelled. "Mark ready" is a transition.
import { prisma } from '../lib/db';
import type { SessionUser } from '../lib/auth/session';
import { canAccessBranch } from '../lib/rbac/branch';
import { isDropped, PICK_LABEL } from '../lib/orders/picking';
import { findOrderById, lockOrderStatus, writeOrderAudit, type OrderRow } from '../prisma/helper/order';
import { pickOrderSchema } from '../schema/order-picking';
import { invalid, notFound } from './access/shared';

const peso = (cents: number) => `₱${(cents / 100).toFixed(2)}`;

export async function pickOrderItems(actor: SessionUser, orderId: string, input: unknown): Promise<OrderRow> {
  const parsed = pickOrderSchema.safeParse(input);
  if (!parsed.success) throw invalid('items', parsed.error.issues[0]?.message ?? 'Invalid picking');
  const order = await findOrderById(orderId);
  // Another branch's order looks the same as a missing one.
  if (!order || !canAccessBranch(actor, order.branchId)) throw notFound('Order');

  await prisma.$transaction(async (tx) => {
    const status = await lockOrderStatus(tx, orderId);
    if (!status) throw notFound('Order');
    if (status !== 'confirmed') throw invalid('status', `Only a confirmed order can be picked. This one is ${status.replaceAll('_', ' ')}`);

    // Read after the lock, so another picker's saved lines are counted.
    const before = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { orderItems: true } });
    const byId = new Map(before.orderItems.map((it) => [it.id, it]));
    const notes: string[] = [];
    for (const { itemId, pickStatus, actualWeightG } of parsed.data.items) {
      const item = byId.get(itemId);
      if (!item) throw invalid('items', 'An item is not on this order');
      if (actualWeightG !== undefined && !item.soldByWeight) throw invalid('items', `${item.productName} is not sold by weight`);
      await tx.orderItem.update({ where: { id: itemId }, data: { pickStatus, actualWeightG } });
      byId.set(itemId, { ...item, pickStatus });
      const weight = actualWeightG === undefined ? '' : ` ${(actualWeightG / 1000).toFixed(3)} kg`;
      notes.push(`${item.productName}: ${PICK_LABEL[pickStatus].toLowerCase()}${weight}`);
    }

    // Weighed packs are not re-priced: a line either counts in full or, when dropped, not at all.
    const kept = [...byId.values()].filter((it) => !isDropped(it.pickStatus));
    const subtotalCents = kept.reduce((sum, it) => sum + it.lineSubtotalCents, 0);
    const cutFeesCents = kept.reduce((sum, it) => sum + it.cutFeeCents, 0);
    // TODO(discounts): reprorate per-line OrderItemDiscount when a line is dropped; safe now only because v1 discounts are 0
    if (before.storeDiscountCents !== 0 || before.specialDiscountCents !== 0) {
      throw new Error('order-picking: per-line discount proration not implemented; cannot reprice an order with store/special discounts');
    }
    const totalCents = Math.max(0, subtotalCents + cutFeesCents + before.deliveryFeeCents - before.storeDiscountCents - before.specialDiscountCents);
    const amountDueCents = Math.max(0, totalCents - before.walletAppliedCents);
    await tx.order.update({ where: { id: orderId }, data: { subtotalCents, cutFeesCents, totalCents, amountDueCents } });

    const change = totalCents === before.totalCents ? '' : `. Total ${peso(before.totalCents)} → ${peso(totalCents)}`;
    const note = `Picking: ${notes.join(', ')}${change}`;
    await tx.orderEvent.create({ data: { orderId, type: 'weight_change', userId: actor.id, note } });
    await writeOrderAudit(
      {
        userId: actor.id,
        action: 'pick_items',
        entityId: orderId,
        branchId: order.branchId,
        detail: `Order ${order.number}: ${note}`,
        oldValues: {
          totalCents: before.totalCents,
          items: parsed.data.items.map(({ itemId }) => {
            const it = before.orderItems.find((i) => i.id === itemId)!;
            return { itemId, pickStatus: it.pickStatus, actualWeightG: it.actualWeightG };
          }),
        },
        newValues: { totalCents, items: parsed.data.items },
      },
      tx,
    );
    // One update per line, on a remote database: more than the 5 second default for a long order.
  }, { maxWait: 10_000, timeout: 30_000 });

  return (await findOrderById(orderId))!;
}
