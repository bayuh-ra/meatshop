// Orders: placement and the thin-spine status lifecycle. Access is enforced at the
// API layer (requirePermission('orders', …) for staff; the customer session for
// placement and customer reads); this service validates, prices, transacts and audits.
// placeOrder persists the order with server-authoritative totals and decrements stock;
// each transition validates the move, writes an OrderEvent + timestamp + one audit row.
import { prisma } from '../lib/db';
import type { SessionUser } from '../lib/auth/session';
import type { OrderStatus } from '../prisma/generated/enums';
import { forbidden, invalid, notFound } from './access/shared';
import { placeOrderSchema, type PlaceOrderInput } from '../schema/orders';
import { priceOrder, type PricedOrder } from '../lib/orders/pricing';
import { canTransition } from '../lib/orders/transitions';
import { dispatchOrderNotification } from '../lib/notifications/dispatch';
import {
  branchHasPin,
  createOrderRow,
  findOrderById,
  listCustomerOrderRows,
  listOrderRows,
  lockOrderStatus,
  restoreStockRow,
  setOrderStatusRow,
  writeOrderAudit,
  type OrderRow,
} from '../prisma/helper/order';

async function resolveCustomerId(userId: string): Promise<string | null> {
  const cust = await prisma.customer.findUnique({ where: { userId }, select: { id: true } });
  return cust?.id ?? null;
}

/**
 * Refuses a delivery the branch's zones do not allow. Without a pin on the order, a pinned branch
 * cannot check the distance, so the pin is required there.
 */
async function assertCanDeliver(input: PlaceOrderInput, priced: PricedOrder): Promise<void> {
  if (input.fulfillment !== 'delivery') return;
  const { lat, lng } = input.deliveryAddress ?? {};
  if ((lat === undefined || lng === undefined) && (await branchHasPin(input.branchId))) {
    throw invalid('deliveryAddress', 'Set a map pin on the delivery address');
  }
  if (!priced.deliverable) throw invalid('deliveryAddress', 'This address is outside our delivery area');
  if (priced.belowMinOrder) throw invalid('lines', 'Your order is below the minimum for delivery to this address');
}

/** A customer places their own order. Totals are recomputed server-side; stock is decremented. */
export async function placeOrder(customer: SessionUser, input: unknown): Promise<OrderRow> {
  if (customer.userType !== 'customer') throw forbidden('Only customers can place orders');
  const parsed = placeOrderSchema.safeParse(input);
  if (!parsed.success) throw invalid('order', parsed.error.issues[0]?.message ?? 'Invalid order');
  const customerId = await resolveCustomerId(customer.id);
  if (!customerId) throw forbidden('No customer profile for this account');
  const priced = await priceOrder(prisma, parsed.data);
  await assertCanDeliver(parsed.data, priced);
  return createOrderRow(parsed.data, priced, { customerId, userId: customer.id });
}

async function transition(actor: SessionUser, id: string, to: OrderStatus, reason?: string): Promise<OrderRow> {
  const order = await findOrderById(id);
  if (!order) throw notFound('Order');
  // Fast pre-check for a friendly error; the authoritative guard is inside the transaction below.
  if (!canTransition(order.status, to)) throw invalid('status', `Cannot move a ${order.status} order to ${to}`);
  let from: OrderStatus = order.status;
  const updated = await prisma.$transaction(async (tx) => {
    // Lock the row and re-check against its live status so two concurrent transitions can't both
    // pass a stale read (which would e.g. restore stock twice on a double cancel).
    const locked = await lockOrderStatus(tx, id);
    if (!locked) throw notFound('Order');
    if (!canTransition(locked, to)) throw invalid('status', `Cannot move a ${locked} order to ${to}`);
    from = locked;
    if (to === 'cancelled') await restoreStockRow(tx, order, actor.id);
    return setOrderStatusRow(tx, { id, from: locked, to, userId: actor.id, reason });
  });
  await writeOrderAudit({
    userId: actor.id,
    action: `status_${to}`,
    entityId: id,
    branchId: order.branchId,
    detail: `Order ${order.number}: ${from} -> ${to}`,
    oldValues: { status: from },
    newValues: { status: to },
  });
  return updated;
}

export async function confirmOrder(actor: SessionUser, id: string): Promise<OrderRow> {
  const order = await transition(actor, id, 'confirmed');
  await dispatchOrderNotification(order, 'confirmed');
  return order;
}
export async function markOutForDelivery(actor: SessionUser, id: string): Promise<OrderRow> {
  const order = await transition(actor, id, 'out_for_delivery');
  await dispatchOrderNotification(order, 'out_for_delivery');
  return order;
}
export const markDelivered = (actor: SessionUser, id: string) => transition(actor, id, 'delivered');
export const cancelOrder = (actor: SessionUser, id: string, reason?: string) => transition(actor, id, 'cancelled', reason);

/** Admin reads (API gates with requirePermission('orders', 'read')). */
export function listOrders(_actor: SessionUser, filter?: { branchId?: string; status?: OrderStatus }): Promise<OrderRow[]> {
  return listOrderRows(filter ?? {});
}
export async function getOrder(_actor: SessionUser, id: string): Promise<OrderRow> {
  const order = await findOrderById(id);
  if (!order) throw notFound('Order');
  return order;
}

/** Customer reads, scoped to the signed-in customer. */
export async function listMyOrders(customer: SessionUser): Promise<OrderRow[]> {
  const customerId = await resolveCustomerId(customer.id);
  if (!customerId) return [];
  return listCustomerOrderRows(customerId);
}
export async function getMyOrder(customer: SessionUser, id: string): Promise<OrderRow> {
  const customerId = await resolveCustomerId(customer.id);
  const order = await findOrderById(id);
  if (!order || !customerId || order.customerId !== customerId) throw notFound('Order');
  return order;
}
