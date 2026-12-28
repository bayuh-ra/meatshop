// Orders: placement and the thin-spine status lifecycle. Access is enforced at the
// API layer (requirePermission('orders', …) for staff; the customer session for
// placement and customer reads); this service validates, prices, transacts and audits.
// createStaffOrder also checks orders:create and the branch itself.
// placeOrder persists the order with server-authoritative totals and decrements stock;
// each transition validates the move, writes an OrderEvent + timestamp + one audit row.
// Delivery orders need a rider before going out; assigning one is not a status change.
import { z } from 'zod';
import { prisma } from '../lib/db';
import type { Prisma } from '../prisma/generated/client';
import type { SessionUser } from '../lib/auth/session';
import type { OrderStatus, RiderStatus, UserStatus } from '../prisma/generated/enums';
import { forbidden, invalid, notFound } from './access/shared';
import { snapshotAddress } from './addresses';
import { addressLine } from '../lib/address-line';
import { customerCanCancel } from '../lib/orders/cancel-window';
import { effectiveSetting } from '../lib/settings/effective';
import type { CustomerOrder } from '../types/customer-order';
import { assertOrderable, assertWithinShopLimits } from './order-guards';
import { placeOrderSchema, type PlaceOrderInput } from '../schema/orders';
import { priceOrder, type PricedOrder } from '../lib/orders/pricing';
import { resolveSlot } from '../lib/orders/slots';
import { canTransition } from '../lib/orders/transitions';
import { can } from '../lib/rbac/can';
import { canAccessBranch } from '../lib/rbac/branch';
import { staffOrderSchema } from '../schema/staff-order';
import type { CollectInput } from '../schema/collect';
import { HttpError } from '../lib/http';
import { dispatchOrderNotification, type OrderNotifyEvent } from '../lib/notifications/dispatch';
import {
  assertOwnKey,
  branchHasPin,
  createOrderRow,
  findCounterRow,
  findCustomerOrderRow,
  findDispatchRow,
  findOrderById,
  findOrderByKey,
  findOrderCustomer,
  findRiderLabel,
  listCustomerOrderRows,
  listOrderRows,
  lockOrderStatus,
  restoreRemovedStockRow,
  restoreStockRow,
  setOrderPaidRow,
  setOrderRiderRow,
  setOrderStatusRow,
  writeOrderAudit,
  type CustomerOrderRow,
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
  // A save that raced past the lookup above gets the first order back, and must not announce it again.
  let replayed = false;
  const placed = await createOrderRow(order, priced, { customerId, userId: customer.id }, { channel: 'online', status: 'placed', slot }, () => { replayed = true; });
  if (!replayed) await dispatchOrderNotification(placed, 'placed');
  return placed;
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
  let replayed = false;
  const created = await createOrderRow(order, priced, { customerId, userId: actor.id }, { channel, status: 'confirmed', slot }, () => { replayed = true; });
  if (replayed) return created;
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

/** Extra values for the status audit row. A check that returns them has that row written inside the transaction. */
type AuditExtra = { note: string; oldValues: Prisma.InputJsonObject; newValues: Prisma.InputJsonObject };

/** Runs under the order's row lock, before the status is written; throwing rolls the change back. */
type DispatchCheck = (
  order: Awaited<ReturnType<typeof findDispatchRow>>,
  tx: Prisma.TransactionClient,
) => void | AuditExtra | Promise<void | AuditExtra>;

/** Why this rider cannot deliver for the branch, or null when they can. */
function riderProblem(rider: { status: RiderStatus; user: { status: UserStatus; branchId: string | null } }, branchId: string): string | null {
  // A login suspended on the Users screen is a suspended rider too.
  if (rider.status === 'suspended' || rider.user.status !== 'active') return 'This rider is suspended';
  if (rider.user.branchId !== branchId) return 'This rider belongs to another branch';
  return null;
}

/** The customer is told of every move made here, once it has committed; a refused move throws before that. */
async function transition(actor: SessionUser, id: string, to: Exclude<OrderNotifyEvent, 'placed'>, reason?: string, check?: DispatchCheck): Promise<OrderRow> {
  const order = await findOrderById(id);
  // Another branch's order looks the same as a missing one.
  if (!order || !canAccessBranch(actor, order.branchId)) throw notFound('Order');
  // Fast pre-check for a friendly error; the authoritative guard is inside the transaction below.
  if (!canTransition(order.status, to)) throw invalid('status', `Cannot move a ${order.status} order to ${to}`);
  let from: OrderStatus = order.status;
  let extra: AuditExtra | undefined;
  const audit = () => ({
    userId: actor.id,
    action: `status_${to}`,
    entityId: id,
    branchId: order.branchId,
    detail: `Order ${order.number}: ${from} -> ${to}${extra ? `, ${extra.note}` : ''}`,
    oldValues: { status: from, ...(extra ? extra.oldValues : {}) },
    newValues: { status: to, ...(extra ? extra.newValues : {}) },
  });
  const updated = await prisma.$transaction(async (tx) => {
    // Lock the row and re-check against its live status so two concurrent transitions can't both
    // pass a stale read (which would e.g. restore stock twice on a double cancel).
    const locked = await lockOrderStatus(tx, id);
    if (!locked) throw notFound('Order');
    if (!canTransition(locked, to)) throw invalid('status', `Cannot move a ${locked} order to ${to}`);
    from = locked;
    if (check) extra = (await check(await findDispatchRow(tx, id), tx)) || undefined;
    if (to === 'cancelled') await restoreStockRow(tx, order, actor.id);
    if (to === 'delivered' || to === 'collected') await restoreRemovedStockRow(tx, order, actor.id);
    const row = await setOrderStatusRow(tx, { id, from: locked, to, userId: actor.id, reason });
    if (extra) await writeOrderAudit(audit(), tx);
    return row;
    // Completion restocks and writes several rows, which can pass the 5 second default on the remote database.
  }, { maxWait: 10_000, timeout: 30_000 });
  if (!extra) await writeOrderAudit(audit());
  await dispatchOrderNotification(updated, to);
  return updated;
}

export const confirmOrder = (actor: SessionUser, id: string) => transition(actor, id, 'confirmed');
export function markOutForDelivery(actor: SessionUser, id: string, guard?: DispatchCheck): Promise<OrderRow> {
  return transition(actor, id, 'out_for_delivery', undefined, async (current, tx) => {
    await guard?.(current, tx);
    const { fulfillment, rider, branchId } = current;
    if (fulfillment !== 'delivery') throw invalid('status', 'Pickup orders do not go out for delivery');
    if (!rider) throw invalid('riderId', 'Assign a rider first');
    // They may have been suspended or moved since they were assigned.
    const problem = riderProblem(rider, branchId);
    if (problem) throw invalid('riderId', `${problem}. Assign another rider`);
  });
}
export const markReady = (actor: SessionUser, id: string) => transition(actor, id, 'ready');
/**
 * Hands a pickup order to the customer: the only way an order becomes `collected`. The PIN must match the order's own; cash still owed (COD or pay at pickup)
 * is taken at the counter. The payment, the move to `collected` and the audit row commit together or not at all.
 */
export function collectAtCounter(actor: SessionUser, id: string, { pin }: CollectInput): Promise<OrderRow> {
  return transition(actor, id, 'collected', undefined, async (current, tx) => {
    if (current.fulfillment !== 'pickup') throw invalid('status', 'Only pickup orders can be collected');
    const { pickupPin, paymentMethod, paymentStatus, amountDueCents } = await findCounterRow(tx, id);
    if (!pin || pin !== pickupPin) throw invalid('pin', "That PIN doesn't match this order");
    const takesCash =
      (paymentMethod === 'cod' || paymentMethod === 'pay_at_pickup') &&
      (paymentStatus === 'unpaid' || paymentStatus === 'partially_paid');
    if (takesCash) await setOrderPaidRow(tx, id);
    return {
      note: 'PIN verified at the counter',
      oldValues: { paymentStatus },
      newValues: { paymentStatus: takesCash ? 'paid' : paymentStatus, collectedCents: takesCash ? amountDueCents : 0 },
    };
  });
}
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

// ---- Customer's own orders. Every read and write is scoped to the signed-in customer. ----

const cancelWindow = async (db: Parameters<typeof effectiveSetting>[0], branchId: string) =>
  String(await effectiveSetting(db, 'cancelWindowStatus', branchId));

/**
 * The customer reads their own reason back. A reason staff typed is for staff, so their cancellation gets a set
 * sentence. Who cancelled comes from the event's author, never from the text, which staff can type freely.
 */
function cancelReasonFor(row: CustomerOrderRow): string | null {
  if (row.status !== 'cancelled') return null;
  const byCustomer = row.orderEvents.some((e) => e.toStatus === 'cancelled' && e.userId === row.customer.userId);
  return byCustomer ? row.cancelReason : 'Cancelled by the store';
}

/** Picks each field by name: what is not listed here never reaches the customer. */
function toCustomerOrder(row: CustomerOrderRow, window: string): CustomerOrder {
  const address = row.deliveryAddress as { label?: string; line?: string; landmark?: string } | null;
  const riderName = row.fulfillment === 'delivery' && row.status !== 'cancelled' ? row.rider?.user.name : undefined;
  return {
    id: row.id,
    number: row.number,
    fulfillment: row.fulfillment,
    status: row.status,
    paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus,
    slot: row.slot,
    deliveryAddress: address ? { label: address.label ?? null, line: address.line ?? '', landmark: address.landmark ?? null } : null,
    subtotalCents: row.subtotalCents,
    storeDiscountCents: row.storeDiscountCents,
    specialDiscountCents: row.specialDiscountCents,
    cutFeesCents: row.cutFeesCents,
    deliveryFeeCents: row.deliveryFeeCents,
    totalCents: row.totalCents,
    refundedCents: row.refundedCents,
    pickupPin: row.pickupPin,
    cancelReason: cancelReasonFor(row),
    placedAt: row.placedAt.toISOString(),
    customerName: `${row.customer.firstName} ${row.customer.lastName}`,
    branch: { name: row.branch.name, phone: row.branch.phone, address: row.branch.address ? addressLine(row.branch.address) : null },
    riderFirstName: riderName?.trim().split(/\s+/)[0] || null,
    canCancel: customerCanCancel(window, row.status),
    orderItems: row.orderItems,
    orderEvents: row.orderEvents.map((e) => ({ toStatus: e.toStatus, createdAt: e.createdAt.toISOString() })),
  };
}

export async function listMyOrders(customer: SessionUser): Promise<CustomerOrder[]> {
  const customerId = await resolveCustomerId(customer.id);
  if (!customerId) return [];
  const rows = await listCustomerOrderRows(customerId);
  const branchIds = [...new Set(rows.map((r) => r.branchId))];
  const windows = new Map(await Promise.all(branchIds.map(async (id) => [id, await cancelWindow(prisma, id)] as const)));
  return rows.map((row) => toCustomerOrder(row, windows.get(row.branchId)!));
}

/** The order, or 404 when it is missing, is another customer's, or the id is not an id at all. */
async function ownOrderRow(customer: SessionUser, id: string): Promise<CustomerOrderRow> {
  const customerId = await resolveCustomerId(customer.id);
  const row = customerId && z.uuid().safeParse(id).success ? await findCustomerOrderRow(id) : null;
  if (!row || row.customerId !== customerId) throw notFound('Order');
  return row;
}

export async function getMyOrder(customer: SessionUser, id: string): Promise<CustomerOrder> {
  const row = await ownOrderRow(customer, id);
  return toCustomerOrder(row, await cancelWindow(prisma, row.branchId));
}

/**
 * A customer cancels their own order, only while the shop's cancel window allows it. Separate from the staff
 * cancelOrder, which may cancel any open order. Stock goes back once: the status is re-read under the row lock.
 */
export async function cancelOwnOrder(customer: SessionUser, id: string, reason?: string): Promise<CustomerOrder> {
  await ownOrderRow(customer, id);
  const order = (await findOrderById(id))!;
  const from = await prisma.$transaction(async (tx) => {
    const locked = await lockOrderStatus(tx, id);
    if (!locked || !customerCanCancel(await cancelWindow(tx, order.branchId), locked)) {
      throw invalid('status', 'This order can no longer be cancelled. Please call the branch.');
    }
    await restoreStockRow(tx, order, customer.id);
    const note = reason ? `Cancelled by customer: ${reason}` : 'Cancelled by customer';
    await setOrderStatusRow(tx, { id, from: locked, to: 'cancelled', userId: customer.id, reason: note });
    return locked;
  });
  await writeOrderAudit({
    userId: customer.id,
    action: 'status_cancelled',
    entityId: id,
    branchId: order.branchId,
    detail: `Order ${order.number}: ${from} -> cancelled by the customer`,
    oldValues: { status: from },
    newValues: { status: 'cancelled' },
  });
  await dispatchOrderNotification(order, 'cancelled');
  return getMyOrder(customer, id);
}
