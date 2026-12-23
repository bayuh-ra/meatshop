// Order emails: render the per-event React template and send via Resend, then
// record an EmailLog row. Never throws — a failed send is logged, not raised,
// so it can never break the order transition that triggered it.
import { createElement } from "react";
import { prisma } from "../db";
import { sendEmail } from "./send";
import OrderConfirmed from "../../components/email/order-confirmed";
import OrderOutForDelivery from "../../components/email/order-out-for-delivery";
import type { OrderRow } from "../../prisma/helper/order";

type OrderEmailEvent = "confirmed" | "out_for_delivery";

const EMAILS: Record<OrderEmailEvent, { subject: string; Component: (props: { orderNumber: string; customerName: string }) => React.ReactElement }> = {
  confirmed: { subject: "Your order is confirmed", Component: OrderConfirmed },
  out_for_delivery: { subject: "Your order is on its way", Component: OrderOutForDelivery },
};

export async function sendOrderEmail(order: OrderRow, event: OrderEmailEvent): Promise<void> {
  const customer = await prisma.customer.findUnique({
    where: { id: order.customerId },
    select: { userId: true, firstName: true, user: { select: { email: true } } },
  });
  const email = customer?.user.email;
  if (!email?.trim()) return; // defensive: no recipient address

  const { subject, Component } = EMAILS[event];
  const customerName = customer?.firstName ?? "there";
  try {
    const { id } = await sendEmail({ to: email, subject, react: createElement(Component, { orderNumber: order.number, customerName }) });
    await prisma.emailLog.create({ data: { toEmail: email, template: "order_confirmation", userId: customer!.userId, orderId: order.id, status: "sent", providerMessageId: id, sentAt: new Date() } });
  } catch (err) {
    await prisma.emailLog.create({ data: { toEmail: email, template: "order_confirmation", userId: customer!.userId, orderId: order.id, status: "failed", error: err instanceof Error ? err.message : String(err) } });
  }
}
