// Order notification dispatcher: the seam the order lifecycle fans out from.
// Called after a placement or status change commits. Best-effort
// and isolated — it never throws, and one channel's failure never blocks another
// or the transition that triggered it. Web push is added as a third channel in
// a later task.
import { prisma } from "../db";
import { createNotification } from "../../prisma/helper/notification";
import { sendOrderEmail } from "../email/order";
import { sendOrderPush } from "./push";
import type { OrderRow } from "../../prisma/helper/order";

export type OrderNotifyEvent =
  | "placed"
  | "confirmed"
  | "ready"
  | "out_for_delivery"
  | "delivered"
  | "failed_delivery"
  | "collected"
  | "cancelled";

const COPY: Record<OrderNotifyEvent, (orderNumber: string, fulfillment: OrderRow["fulfillment"]) => { title: string; body: string }> = {
  placed: (n) => ({ title: "Order placed", body: `We've received your order ${n}. We'll let you know once it's confirmed.` }),
  confirmed: (n) => ({ title: "Order confirmed", body: `Your order ${n} is confirmed and being prepared.` }),
  ready: (n, fulfillment) => ({
    title: "Order ready",
    body: fulfillment === "pickup" ? `Your order ${n} is ready for pickup.` : `Your order ${n} is packed and waiting for a rider.`,
  }),
  out_for_delivery: (n) => ({ title: "Out for delivery", body: `Your order ${n} is on its way.` }),
  delivered: (n) => ({ title: "Order delivered", body: `Your order ${n} has been delivered.` }),
  // No reason in either of these two: what staff type is for staff.
  failed_delivery: (n) => ({ title: "Delivery unsuccessful", body: `We couldn't deliver your order ${n}. Please contact the branch.` }),
  collected: (n) => ({ title: "Order collected", body: `Your order ${n} has been collected. Thank you!` }),
  cancelled: (n) => ({ title: "Order cancelled", body: `Your order ${n} has been cancelled.` }),
};

export async function dispatchOrderNotification(order: OrderRow, event: OrderNotifyEvent): Promise<void> {
  try {
    const customer = await prisma.customer.findUnique({ where: { id: order.customerId }, select: { userId: true } });
    if (!customer) return;
    const { title, body } = COPY[event](order.number, order.fulfillment);

    // Bell (DB) — the authoritative channel.
    try {
      await createNotification(prisma, { userId: customer.userId, orderId: order.id, title, body });
    } catch (err) {
      console.error("[notify] bell failed", err);
    }

    // Email — sendOrderEmail logs its own failures, but stay isolated regardless.
    try {
      await sendOrderEmail(order, event);
    } catch (err) {
      console.error("[notify] email failed", err);
    }

    // Web push — no-ops when VAPID keys are unset; prunes dead subscriptions.
    try {
      await sendOrderPush(customer.userId, { title, body, url: `/my-orders/${order.id}` });
    } catch (err) {
      console.error("[notify] push failed", err);
    }
  } catch (err) {
    // A notification must never fail the transition that triggered it.
    console.error("[notify] dispatch failed", err);
  }
}
