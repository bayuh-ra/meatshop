import { z } from "zod";

// Thin-spine order placement. Payment is restricted to cash paths (COD / pay at
// pickup) in v1; no online gateway. The client never sends prices or totals —
// the server recomputes them authoritatively — so the payload is a strict object
// and any price-like field (totalCents, subtotalCents, …) is rejected.
export const ORDER_PAYMENT_METHODS = ["cod", "pay_at_pickup"] as const;
export const ORDER_FULFILLMENTS = ["delivery", "pickup"] as const;

const orderLineSchema = z.object({
  productId: z.string().uuid("Invalid product"),
  qty: z.number().int().min(1, "Quantity must be at least 1"),
  weightKg: z.number().positive().optional(),
  cutId: z.string().uuid("Invalid cut").optional(),
  note: z.string().max(500).optional(),
});

// Delivery address is stored as JSON; its exact shape varies, so extra keys pass through.
const deliveryAddressSchema = z.looseObject({
  label: z.string().optional(),
  line: z.string().optional(),
  // Rider instructions. Too long is refused, so nothing the customer wrote is cut off unnoticed.
  landmark: z.string().max(200, 'Keep the rider note to 200 characters').optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

export const placeOrderSchema = z.strictObject({
  idempotencyKey: z.string().uuid("Invalid idempotency key"),
  branchId: z.string().uuid("Choose a branch"),
  fulfillment: z.enum(ORDER_FULFILLMENTS),
  paymentMethod: z.enum(ORDER_PAYMENT_METHODS),
  slot: z.string().min(1, "Choose a slot"),
  // The start of a scheduled slot; left out for ASAP. The server checks it and writes its own `slot` label.
  slotStart: z.iso.datetime({ offset: true, error: "Choose a slot" }).optional(),
  // One of the customer's saved addresses. The server copies it into the order's delivery address; a
  // `deliveryAddress.landmark` sent with it replaces the saved landmark (rider instructions for this order).
  addressId: z.string().uuid('Choose an address').optional(),
  deliveryAddress: deliveryAddressSchema.nullable().optional(),
  lines: z.array(orderLineSchema).min(1, "Your cart is empty"),
});

export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;
export type OrderLineInput = z.infer<typeof orderLineSchema>;

// Staff status actions. Each maps to one service transition.
export const ORDER_TRANSITIONS = ['confirm', 'ready', 'out_for_delivery', 'delivered', 'failed', 'collected', 'cancel'] as const;
export const orderTransitionSchema = z.strictObject({
  to: z.enum(ORDER_TRANSITIONS),
  reason: z.string().max(500).optional(),
});
export type OrderTransitionInput = z.infer<typeof orderTransitionSchema>;

export const assignRiderSchema = z.strictObject({ riderId: z.string().uuid('Choose a rider') });
export type AssignRiderInput = z.infer<typeof assignRiderSchema>;

// A customer cancelling their own order.
export const CANCEL_REASONS = ['Changed my mind', 'Ordered by mistake', 'Delivery takes too long', 'Want to change items'] as const;
export const cancelOwnOrderSchema = z.strictObject({ reason: z.enum(CANCEL_REASONS).optional() });
export type CancelReason = (typeof CANCEL_REASONS)[number];
