// Order notification dispatcher: the seam the order lifecycle fans out from.
// Called after a transition commits (confirmed / out_for_delivery). Best-effort
// and isolated — it never throws, and one channel's failure never blocks another
// or the transition that triggered it. Web push is added as a third channel in
// a later task.
import { prisma } from "../db";
import { createNotification } from "../../prisma/helper/notification";
import { sendOrderEmail } from "../email/order";
import { sendOrderPush } from "./push";
import type { OrderRow } from "../../prisma/helper/order";

type OrderNotifyEvent = "confirmed" | "out_for_delivery";

const COPY: Record<OrderNotifyEvent, (orderNumber: string) => { title: string; body: string }> = {
  confirmed: (n) => ({ title: "Order confirmed", body: `Your order ${n} is confirmed and being prepared.` }),
  out_for_delivery: (n) => ({ title: "Out for delivery", body: `Your order ${n} is on its way.` }),
};

export async function dispatchOrderNotification(order: OrderRow, event: OrderNotifyEvent): Promise<void> {
  try {
    const customer = await prisma.customer.findUnique({ where: { id: order.customerId }, select: { userId: true } });
    if (!customer) return;
    const { title, body } = COPY[event](order.number);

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
