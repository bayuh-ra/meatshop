// Allowed order-status transitions for the thin-spine lifecycle. Staff drive
// placed -> confirmed -> out_for_delivery -> delivered, and may cancel from any
// open state. States not used in this slice have no transitions defined yet.
import type { OrderStatus } from "../../prisma/generated/enums";

export const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  placed: ["confirmed", "cancelled"],
  confirmed: ["out_for_delivery", "cancelled"],
  out_for_delivery: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
  // Not driven in the thin spine (reserved for later slices):
  awaiting_confirmation: [],
  preparing: [],
  ready: [],
  collected: [],
  failed_delivery: [],
};

/** True when `to` is a permitted next status from `from` in this slice. */
export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}
