// Allowed order-status transitions. Staff drive placed -> confirmed -> ready, then either
// out_for_delivery -> delivered (or failed_delivery, which can be re-dispatched) for delivery,
// or collected for pickup, and may cancel from any open state. Rules that depend on the order
// itself (fulfillment, assigned rider) are enforced in services/orders.ts.
import type { OrderStatus } from "../../prisma/generated/enums";

export const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  placed: ["confirmed", "cancelled"],
  confirmed: ["ready", "out_for_delivery", "cancelled"],
  ready: ["out_for_delivery", "collected", "cancelled"],
  out_for_delivery: ["delivered", "failed_delivery", "cancelled"],
  failed_delivery: ["out_for_delivery", "cancelled"],
  delivered: [],
  collected: [],
  cancelled: [],
  // Not driven yet (reserved for later slices):
  awaiting_confirmation: [],
  preparing: [],
};

/** True when `to` is a permitted next status from `from` in this slice. */
export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}
