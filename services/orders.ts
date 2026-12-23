// Orders: placement and the thin-spine status lifecycle. Access is enforced at the
// API layer (requirePermission('orders', …) for staff; the customer session for
// placement and customer reads); this service validates, prices, transacts and audits.
// createStaffOrder also checks orders:create and the branch itself.
// placeOrder persists the order with server-authoritative totals and decrements stock;
// each transition validates the move, writes an OrderEvent + timestamp + one audit row.
// Delivery orders need a rider before going out; assigning one is not a status change.
import { prisma } from '../lib/db';
import type { Prisma } from '../prisma/generated/client';
import type { SessionUser } from '../lib/auth/session';
import type { OrderStatus, RiderStatus, UserStatus } from '../prisma/generated/enums';
import { forbidden, invalid, notFound } from './access/shared';
import { snapshotAddress } from './addresses';
import { assertOrderable, assertWithinShopLimits } from './order-guards';
import { placeOrderSchema, type PlaceOrderInput } from '../schema/orders';
import { priceOrder, type PricedOrder } from '../lib/orders/pricing';
import { resolveSlot } from '../lib/orders/slots';
import { canTransition } from '../lib/orders/transitions';
import { can } from '../lib/rbac/can';
import { canAccessBranch } from '../lib/rbac/branch';
import { staffOrderSchema } from '../schema/staff-order';
import { HttpError } from '../lib/http';
import { dispatchOrderNotification } from '../lib/notifications/dispatch';
import {
  assertOwnKey,
  branchHasPin,
  createOrderRow,
  findDispatchRow,
  findOrderById,
  findOrderByKey,
  findOrderCustomer,
  findRiderLabel,
  listCustomerOrderRows,
  listOrderRows,
  lockOrderStatus,
  restoreStockRow,
  setOrderRiderRow,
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
  // The rider only collects for COD, so this order would be delivered without anyone taking the money.
  if (input.paymentMethod === 'pay_at_pickup') throw invalid('paymentMethod', 'Pay at pickup is for pickup orders only');
  const { lat, lng } = input.deliveryAddress ?? {};
  if ((lat === undefined || lng === undefined) && (await branchHasPin(input.branchId))) {
    throw invalid('deliveryAddress', 'Set a map pin on the delivery address');
  }
  if (!priced.deliverable) throw invalid('deliveryAddress', 'This address is outside our delivery area');
  if (priced.belowMinOrder) throw invalid('lines', 'Your order is below the minimum for delivery to this address');
}

/**
 * A delivery to a saved address takes its delivery address from the address book, never from the client,
 * apart from rider instructions typed for this order. Another customer's address answers 404.
 */
async function withSavedAddress(input: PlaceOrderInput, customerId: string): Promise<PlaceOrderInput> {
  if (input.fulfillment !== 'delivery' || !input.addressId) return input;
  const saved = await snapshotAddress(customerId, input.addressId);
  const landmark = input.deliveryAddress?.landmark?.trim() || saved.landmark;
  return { ...input, deliveryAddress: { ...saved, landmark } };
}

/** A customer places their own order. Totals are recomputed server-side; stock is decremented. */
export async function placeOrder(customer: SessionUser, input: unknown): Promise<OrderRow> {
  if (customer.userType !== 'customer') throw forbidden('Only customers can place orders');
  const parsed = placeOrderSchema.safeParse(input);
  if (!parsed.success) throw invalid('order', parsed.error.issues[0]?.message ?? 'Invalid order');
  const customerId = await resolveCustomerId(customer.id);
  if (!customerId) throw forbidden('No customer profile for this account');
  // Before any check: a retried save gets its order back even if the shop has changed since.
  const existing = await findOrderByKey(parsed.data.idempotencyKey);
  if (existing) {
    assertOwnKey(existing, customerId);
    return existing;
  }
  // A customer delivery goes to a saved address; staff may still type one.
  if (parsed.data.fulfillment === 'delivery' && !parsed.data.addressId) throw invalid('addressId', 'Choose a delivery address');
  const order = await withSavedAddress(parsed.data, customerId);
  await assertOrderable(prisma, order);
  const priced = await priceOrder(prisma, order);
  await assertCanDeliver(order, priced);
  await assertWithinShopLimits(prisma, order, priced);
  const slot = await resolveSlot(prisma, order.branchId, order.slotStart, new Date());
  return createOrderRow(order, priced, { customerId, userId: customer.id }, { channel: 'online', status: 'placed', slot });
}

/**
 * Staff take an order for an existing customer. Same server pricing, checks, delivery rules and stock decrement
 * as checkout, without the shop's minimum order and COD limit. It starts `confirmed`: staff have already agreed
 * it with the customer.
 */
export async function createStaffOrder(actor: SessionUser, input: unknown): Promise<OrderRow> {
  if (!(await can(actor, 'orders', 'create'))) throw forbidden();
  const parsed = staffOrderSchema.safeParse(input);
  if (!parsed.success) throw invalid('order', parsed.error.issues[0]?.message ?? 'Invalid order');
  const { customerId, channel, ...rest } = parsed.data;
  if (!canAccessBranch(actor, rest.branchId)) throw forbidden('Not your branch');
  // A retried save returns the order already made, without a second audit row or notice.
  const existing = await findOrderByKey(rest.idempotencyKey);
  if (existing) {
    assertOwnKey(existing, customerId);
    return existing;
  }
  const customer = await findOrderCustomer(customerId);
  if (!customer) throw invalid('customerId', 'Customer not found');
  if (customer.user.status !== 'active') throw invalid('customerId', 'This customer account is not active');

  const order = await withSavedAddress({ ...rest, deliveryAddress: rest.fulfillment === 'delivery' ? rest.deliveryAddress : null }, customerId);
  await assertOrderable(prisma, order);
  const priced = await priceOrder(prisma, order);
  await assertCanDeliver(order, priced);
  const slot = await resolveSlot(prisma, order.branchId, order.slotStart, new Date());
  const created = await createOrderRow(order, priced, { customerId, userId: actor.id }, { channel, status: 'confirmed', slot });
  await writeOrderAudit({
    userId: actor.id,
    action: 'create',
    entityId: created.id,
    branchId: created.branchId,
    detail: `Order ${created.number}: created by staff (${channel === 'phone' ? 'phone' : 'walk-in'})`,
    oldValues: null,
    newValues: { status: created.status, totalCents: created.totalCents, customerId },
  });
  await dispatchOrderNotification(created, 'confirmed');
  return created;
}

/** Runs under the order's row lock, before the status is written; throwing rolls the change back. */
type DispatchCheck = (order: Awaited<ReturnType<typeof findDispatchRow>>, tx: Prisma.TransactionClient) => void | Promise<void>;

/** Why this rider cannot deliver for the branch, or null when they can. */
function riderProblem(rider: { status: RiderStatus; user: { status: UserStatus; branchId: string | null } }, branchId: string): string | null {
  // A login suspended on the Users screen is a suspended rider too.
  if (rider.status === 'suspended' || rider.user.status !== 'active') return 'This rider is suspended';
  if (rider.user.branchId !== branchId) return 'This rider belongs to another branch';
  return null;
}

async function transition(actor: SessionUser, id: string, to: OrderStatus, reason?: string, check?: DispatchCheck): Promise<OrderRow> {
  const order = await findOrderById(id);
  // Another branch's order looks the same as a missing one.
  if (!order || !canAccessBranch(actor, order.branchId)) throw notFound('Order');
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
    if (check) await check(await findDispatchRow(tx, id), tx);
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
export async function markOutForDelivery(actor: SessionUser, id: string, guard?: DispatchCheck): Promise<OrderRow> {
  const order = await transition(actor, id, 'out_for_delivery', undefined, async (current, tx) => {
    await guard?.(current, tx);
    const { fulfillment, rider, branchId } = current;
    if (fulfillment !== 'delivery') throw invalid('status', 'Pickup orders do not go out for delivery');
    if (!rider) throw invalid('riderId', 'Assign a rider first');
    // They may have been suspended or moved since they were assigned.
    const problem = riderProblem(rider, branchId);
    if (problem) throw invalid('riderId', `${problem}. Assign another rider`);
  });
  await dispatchOrderNotification(order, 'out_for_delivery');
  return order;
}
export const markReady = (actor: SessionUser, id: string) => transition(actor, id, 'ready');
export const markCollected = (actor: SessionUser, id: string) =>
  transition(actor, id, 'collected', undefined, ({ fulfillment }) => {
    if (fulfillment !== 'pickup') throw invalid('status', 'Only pickup orders can be collected');
  });
/** The reason is kept on the status event. Stock stays out so the order can be re-dispatched. */
export async function markFailedDelivery(actor: SessionUser, id: string, reason: string, guard?: DispatchCheck): Promise<OrderRow> {
  const note = reason.trim();
  if (!note) throw invalid('reason', 'Say why the delivery failed');
  return transition(actor, id, 'failed_delivery', note, guard);
}

/**
 * Puts a rider on a delivery order. While `ready` the first rider wins, unless that rider can no longer
 * deliver; after a failed delivery the rider can be replaced for the re-dispatch. Repeating the same
 * rider changes nothing. The rider must belong to the order's branch and not be suspended. API gates with requirePermission('orders', 'update').
 */
export async function assignRider(actor: SessionUser, id: string, riderId: string): Promise<OrderRow> {
  const order = await findOrderById(id);
  if (!order || !canAccessBranch(actor, order.branchId)) throw notFound('Order');
  const rider = await findRiderLabel(riderId);
  if (!rider) throw invalid('riderId', 'Rider not found');
  const problem = riderProblem(rider, order.branchId);
  if (problem) throw invalid('riderId', problem);
  let previous: string | null = null;
  const assigned = await prisma.$transaction(async (tx) => {
    const locked = await lockOrderStatus(tx, id);
    if (!locked) throw notFound('Order');
    if (locked !== 'ready' && locked !== 'failed_delivery') throw invalid('status', `Cannot assign a rider to a ${locked} order`);
    const current = await findDispatchRow(tx, id);
    if (current.fulfillment !== 'delivery') throw invalid('riderId', 'Pickup orders do not need a rider');
    if (current.riderId === riderId) return false;
    if (locked === 'ready' && current.rider && !riderProblem(current.rider, current.branchId)) throw new HttpError(409, 'CONFLICT', 'Another rider is already assigned to this order');
    previous = current.riderId;
    const verb = previous ? 'reassigned' : 'assigned';
    await setOrderRiderRow(tx, { id, riderId, userId: actor.id, note: `Rider ${verb}: ${rider.user.name} (${rider.plateNo})` });
    return true;
  });
  if (assigned) {
    await writeOrderAudit({
      userId: actor.id,
      action: 'assign_rider',
      entityId: id,
      branchId: order.branchId,
      detail: `Order ${order.number}: ${previous ? 'reassigned to' : 'assigned'} ${rider.user.name}`,
      oldValues: { riderId: previous },
      newValues: { riderId },
    });
  }
  return getOrder(actor, id);
}
export const markDelivered = (actor: SessionUser, id: string, guard?: DispatchCheck) => transition(actor, id, 'delivered', undefined, guard);
export const cancelOrder = (actor: SessionUser, id: string, reason?: string) => transition(actor, id, 'cancelled', reason);

/** Admin reads (API gates with requirePermission('orders', 'read')). */
export function listOrders(_actor: SessionUser, filter?: { branchId?: string; status?: OrderStatus }): Promise<OrderRow[]> {
  return listOrderRows(filter ?? {});
}
export async function getOrder(actor: SessionUser, id: string): Promise<OrderRow> {
  const order = await findOrderById(id);
  if (!order || !canAccessBranch(actor, order.branchId)) throw notFound('Order');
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
