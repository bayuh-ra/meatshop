// Order row access: create (persist + stock decrement, idempotent) and read.
// Status transitions, listing and audit live alongside this in services/orders.ts
// and later helpers. Every multi-write path runs inside one transaction.
import { Prisma } from '../generated/client';
import type { OrderChannel, OrderStatus } from '../generated/enums';
import { prisma } from '../../lib/db';
import { addStock, takeStock, topUpLatestBatch } from '../../services/inventory/stock';
import type { PlaceOrderInput } from '../../schema/orders';
import type { PricedOrder } from '../../lib/orders/pricing';
import { lineGrams } from '../../lib/orders/line-amount';
import { invalid } from '../../services/access/shared';
import type { ChosenSlot } from '../../lib/orders/slots';
import { effectiveSetting } from '../../lib/settings/effective';
import { HttpError } from '../../lib/http';
import { countSlotOrders, lockSlot } from './opening-hours';

const orderInclude = {
  // By id (time ordered), so a line keeps its place after it is updated.
  orderItems: { orderBy: { id: 'asc' } },
  orderEvents: { orderBy: { createdAt: 'asc' } },
  customer: { select: { firstName: true, lastName: true, mobile: true } },
  branch: { select: { name: true } },
} satisfies Prisma.OrderInclude;
export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

function newOrderNumber(): string {
  return `ORD-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
}
function newPickupPin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/** Stock units to take for a line: grams for weighted products, whole units otherwise. */
function stockUnits(line: PlaceOrderInput['lines'][number], soldByWeight: boolean): number {
  return soldByWeight ? lineGrams(line) : line.qty;
}

/** An idempotency key only ever gives back the order of the customer it was used for. */
export function assertOwnKey(order: { customerId: string }, customerId: string): void {
  if (order.customerId !== customerId) throw invalid('idempotencyKey', 'This order could not be saved. Please try again.');
}

/** Where a new order came from, where it starts and which time slot it takes. Customer checkout is online and `placed`. */
type NewOrderStart = { channel: OrderChannel; status: 'placed' | 'confirmed'; slot?: ChosenSlot };

/**
 * Persists a placed order with its items, decrements branch stock (FEFO via takeStock), and
 * writes the initial status event — all in one transaction. Idempotent on idempotencyKey:
 * a repeat returns the existing order without touching stock. Throws 409 SLOT_FULL when the slot has no seat left.
 */
export async function createOrderRow(
  input: PlaceOrderInput,
  priced: PricedOrder,
  actor: { customerId: string; userId: string },
  start: NewOrderStart = { channel: 'online', status: 'placed' },
  /** Told when the key already had an order, so nothing new was made. */
  onReplay?: () => void,
): Promise<OrderRow> {
  const { slot } = start;
  return prisma.$transaction(async (tx) => {
    const capacity = slot ? Number(await effectiveSetting(tx, 'slotCapacity', input.branchId)) : 0;
    // Locked before anything is read or taken: the next placement into this slot then counts this order.
    if (slot && capacity > 0) await lockSlot(tx, input.branchId, slot.slotStart);

    const existing = await tx.order.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: orderInclude });
    if (existing) {
      assertOwnKey(existing, actor.customerId);
      onReplay?.();
      return existing;
    }

    if (slot && capacity > 0) {
      const taken = (await countSlotOrders(tx, input.branchId, [slot.slotStart])).get(slot.slotStart.getTime()) ?? 0;
      if (taken >= capacity) {
        const message = 'That time slot is full. Choose another';
        throw new HttpError(409, 'SLOT_FULL', message, { slot: [message] });
      }
    }

    const number = newOrderNumber();

    // Decrement stock first; takeStock throws 409 if short, rolling back the whole transaction.
    for (let i = 0; i < input.lines.length; i++) {
      const item = priced.items[i];
      await takeStock(tx, {
        branchProductId: item.branchProductId,
        quantity: stockUnits(input.lines[i], item.soldByWeight),
        type: 'sale',
        reason: `Order ${number}`,
        userId: actor.userId,
      });
    }

    return tx.order.create({
      data: {
        number,
        idempotencyKey: input.idempotencyKey,
        branchId: input.branchId,
        customerId: actor.customerId,
        deliveryZoneId: priced.deliveryZoneId ?? undefined,
        channel: start.channel,
        fulfillment: input.fulfillment,
        status: start.status,
        confirmedAt: start.status === 'confirmed' ? new Date() : undefined,
        paymentMethod: input.paymentMethod,
        paymentStatus: 'unpaid',
        deliveryAddress: (input.deliveryAddress ?? undefined) as Prisma.InputJsonValue | undefined,
        slot: slot?.label ?? input.slot,
        slotStart: slot?.slotStart,
        subtotalCents: priced.subtotalCents,
        storeDiscountCents: priced.storeDiscountCents,
        specialDiscountCents: priced.specialDiscountCents,
        cutFeesCents: priced.cutFeesCents,
        deliveryFeeCents: priced.deliveryFeeCents,
        totalCents: priced.totalCents,
        walletAppliedCents: 0,
        amountDueCents: priced.totalCents,
        refundedCents: 0,
        pickupPin: newPickupPin(),
        prepMinutes: priced.prepMinutes,
        coldChain: priced.coldChain,
        maxDeliveryMins: priced.maxDeliveryMins,
        placedAt: new Date(),
        orderItems: {
          create: priced.items.map((it, i) => ({
            branchProductId: it.branchProductId,
            productId: it.productId,
            productName: it.productName,
            sku: it.sku,
            quantity: it.quantity,
            soldByWeight: it.soldByWeight,
            // For weighted lines store the grams actually taken, so cancel can restore stock exactly.
            estWeightG: it.soldByWeight ? stockUnits(input.lines[i], true) : (it.estWeightG ?? undefined),
            unitPriceCents: it.unitPriceCents,
            lineSubtotalCents: it.lineSubtotalCents,
            totalDiscountCents: it.totalDiscountCents,
            finalPriceCents: it.finalPriceCents,
            cutOptionId: it.cutOptionId ?? undefined,
            cutName: it.cutName ?? undefined,
            cutFeeCents: it.cutFeeCents,
            specialEligible: it.specialEligible,
            pickStatus: 'pending',
            note: it.note ?? undefined,
          })),
        },
        orderEvents: {
          create: { type: 'status_change', toStatus: start.status, userId: actor.userId },
        },
      },
      include: orderInclude,
    });
    // Orders for one slot queue on its lock, which takes longer than the 5 second default at busy times.
  }, { maxWait: 10_000, timeout: 30_000 });
}

export function findOrderByKey(idempotencyKey: string): Promise<OrderRow | null> {
  return prisma.order.findUnique({ where: { idempotencyKey }, include: orderInclude });
}

export function findOrderCustomer(id: string) {
  return prisma.customer.findUnique({ where: { id }, select: { id: true, user: { select: { status: true } } } });
}

export function findOrderById(id: string): Promise<OrderRow | null> {
  return prisma.order.findUnique({ where: { id }, include: orderInclude });
}

export function listOrderRows(filter: { branchId?: string; status?: OrderStatus } = {}): Promise<OrderRow[]> {
  return prisma.order.findMany({ where: { branchId: filter.branchId, status: filter.status }, include: orderInclude, orderBy: { placedAt: 'desc' } });
}

// What a customer's own screens read. A select, not an include: a new column stays private until it is listed here.
const customerOrderSelect = {
  id: true, number: true, branchId: true, customerId: true, fulfillment: true, status: true, paymentMethod: true, paymentStatus: true,
  deliveryAddress: true, slot: true, subtotalCents: true, storeDiscountCents: true, specialDiscountCents: true, cutFeesCents: true,
  deliveryFeeCents: true, totalCents: true, refundedCents: true, pickupPin: true, cancelReason: true, placedAt: true,
  customer: { select: { firstName: true, lastName: true, userId: true } },
  branch: { select: { name: true, phone: true, address: true } },
  rider: { select: { user: { select: { name: true } } } },
  orderItems: {
    orderBy: { id: 'asc' },
    select: {
      id: true, productName: true, quantity: true, soldByWeight: true, estWeightG: true, actualWeightG: true,
      unitPriceCents: true, lineSubtotalCents: true, cutName: true, cutFeeCents: true, note: true, pickStatus: true,
    },
  },
  // Status changes only: rider and edit events carry staff notes, and no note is read. The author only tells
  // whether the customer cancelled; it is not sent.
  orderEvents: { where: { type: 'status_change' }, orderBy: { createdAt: 'asc' }, select: { toStatus: true, createdAt: true, userId: true } },
} satisfies Prisma.OrderSelect;
export type CustomerOrderRow = Prisma.OrderGetPayload<{ select: typeof customerOrderSelect }>;

export function listCustomerOrderRows(customerId: string): Promise<CustomerOrderRow[]> {
  return prisma.order.findMany({ where: { customerId }, select: customerOrderSelect, orderBy: { placedAt: 'desc' } });
}

export function findCustomerOrderRow(id: string): Promise<CustomerOrderRow | null> {
  return prisma.order.findUnique({ where: { id }, select: customerOrderSelect });
}

/**
 * Locks the order row (FOR UPDATE) and returns its current status, or null when it does not exist.
 * Serializes concurrent transitions so two staff cannot both pass the transition check on a stale read.
 */
export async function lockOrderStatus(tx: Prisma.TransactionClient, id: string): Promise<OrderStatus | null> {
  const rows = await tx.$queryRaw<{ status: OrderStatus }[]>(Prisma.sql`SELECT status FROM orders WHERE id = ${id}::uuid FOR UPDATE`);
  return rows[0]?.status ?? null;
}

/** The fields that decide dispatch rules. Read after lockOrderStatus so they cannot change underneath. */
export function findDispatchRow(tx: Prisma.TransactionClient, id: string) {
  return tx.order.findUniqueOrThrow({
    where: { id },
    select: { fulfillment: true, riderId: true, branchId: true, rider: { select: { status: true, user: { select: { status: true, branchId: true } } } } },
  });
}

/** What the counter hand-over checks and settles. Read after lockOrderStatus so it cannot change underneath. */
export function findCounterRow(tx: Prisma.TransactionClient, id: string) {
  return tx.order.findUniqueOrThrow({
    where: { id },
    select: { pickupPin: true, paymentMethod: true, paymentStatus: true, amountDueCents: true },
  });
}

export async function setOrderPaidRow(tx: Prisma.TransactionClient, id: string): Promise<void> {
  await tx.order.update({ where: { id }, data: { paymentStatus: 'paid' } });
}

export function findRiderLabel(id: string) {
  return prisma.rider.findUnique({ where: { id }, select: { plateNo: true, status: true, user: { select: { name: true, status: true, branchId: true } } } });
}

/** Puts a rider on the order with a `rider` event (status unchanged), inside the caller's transaction. */
export async function setOrderRiderRow(
  tx: Prisma.TransactionClient,
  args: { id: string; riderId: string; userId: string; note: string },
): Promise<void> {
  await tx.order.update({ where: { id: args.id }, data: { riderId: args.riderId } });
  await tx.orderEvent.create({ data: { orderId: args.id, type: 'rider', userId: args.userId, note: args.note } });
}

/** Writes the status change + timestamp + a status_change event, inside the caller's transaction. */
export async function setOrderStatusRow(
  tx: Prisma.TransactionClient,
  args: { id: string; from: OrderStatus; to: OrderStatus; userId: string; reason?: string | null },
): Promise<OrderRow> {
  const data: Prisma.OrderUpdateInput = { status: args.to };
  if (args.to === 'confirmed') data.confirmedAt = new Date();
  if (args.to === 'delivered' || args.to === 'collected') data.completedAt = new Date();
  if (args.to === 'cancelled') {
    data.cancelledAt = new Date();
    if (args.reason) data.cancelReason = args.reason;
  }
  await tx.order.update({ where: { id: args.id }, data });
  await tx.orderEvent.create({
    data: { orderId: args.id, type: 'status_change', fromStatus: args.from, toStatus: args.to, userId: args.userId, note: args.reason ?? null },
  });
  return tx.order.findUniqueOrThrow({ where: { id: args.id }, include: orderInclude });
}

/** Gives one line's placement decrement back (refund_restock). Weighted lines use the grams stored on estWeightG. */
async function restoreLineStock(tx: Prisma.TransactionClient, it: OrderRow['orderItems'][number], reason: string, userId: string): Promise<void> {
  const qty = it.soldByWeight ? (it.estWeightG ?? 0) : it.quantity;
  if (qty <= 0) return;
  const back = await topUpLatestBatch(tx, { branchProductId: it.branchProductId, quantity: qty, type: 'refund_restock', reason, userId });
  if (back) return;
  const far = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  await addStock(tx, { branchProductId: it.branchProductId, quantity: qty, expiryDate: far, type: 'refund_restock', reason, userId });
}

/** Puts an order's stock back when it is cancelled: every line, whatever picking said, as before it was placed. */
export async function restoreStockRow(tx: Prisma.TransactionClient, order: OrderRow, userId: string): Promise<void> {
  for (const it of order.orderItems) await restoreLineStock(tx, it, `Cancel order ${order.number}`, userId);
}

/**
 * Puts back the lines taken off the order, when it is delivered or collected: those goods stayed on the shelf.
 * Out-of-stock lines stay taken (shrinkage). Both statuses are final, so this and a cancel never both run.
 */
export async function restoreRemovedStockRow(tx: Prisma.TransactionClient, order: OrderRow, userId: string): Promise<void> {
  const removed = await tx.orderItem.findMany({ where: { orderId: order.id, pickStatus: 'removed' } });
  for (const it of removed) await restoreLineStock(tx, it, `Removed from order ${order.number}`, userId);
}

/** Puts refunded lines back. The caller chooses them: delivered lines that no earlier refund restocked. */
export async function restoreRefundedStockRow(
  tx: Prisma.TransactionClient,
  order: { number: string },
  items: OrderRow['orderItems'],
  userId: string,
): Promise<void> {
  for (const it of items) await restoreLineStock(tx, it, `Refund of order ${order.number}`, userId);
}

/** One audit_logs row under the Orders module (entity 'order'). Pass `db` to write it inside a transaction. */
export async function writeOrderAudit(data: {
  userId: string;
  action: string;
  entityId: string;
  branchId: string | null;
  detail: string;
  oldValues: Prisma.InputJsonValue | null;
  newValues: Prisma.InputJsonValue | null;
}, db: Prisma.TransactionClient = prisma): Promise<void> {
  const moduleId = (await db.module.findUnique({ where: { key: 'orders' }, select: { id: true } }))?.id ?? null;
  await db.auditLog.create({
    data: {
      userId: data.userId,
      moduleId,
      action: data.action,
      entity: 'order',
      entityId: data.entityId,
      branchId: data.branchId,
      detail: data.detail,
      oldValues: data.oldValues ?? undefined,
      newValues: data.newValues ?? undefined,
    },
  });
}

/** True when the branch's address has a map pin, so delivery distance can be measured. */
export async function branchHasPin(branchId: string): Promise<boolean> {
  const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { addressId: true } });
  return !!branch?.addressId;
}
