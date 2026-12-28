// Order emails: render the per-event React template and send via Resend, then
// record an EmailLog row. Never throws — a failed send is logged, not raised,
// so it can never break the order transition that triggered it.
import { createElement, type ReactElement } from "react";
import { prisma } from "../db";
import { sendEmail } from "./send";
import OrderConfirmed from "../../components/email/order-confirmed";
import OrderOutForDelivery from "../../components/email/order-out-for-delivery";
import OrderUpdate, { type OrderUpdateCopy } from "../../components/email/order-update";
import type { OrderNotifyEvent } from "../notifications/dispatch";
import type { OrderRow } from "../../prisma/helper/order";

type Template = { subject: string; Component: (props: { orderNumber: string; customerName: string }) => ReactElement };

const update = (subject: string, copy: OrderUpdateCopy): Template => ({
  subject,
  Component: (props) => createElement(OrderUpdate, { ...props, copy }),
});

const EMAILS: Record<OrderNotifyEvent, (fulfillment: OrderRow["fulfillment"]) => Template> = {
  placed: () => update("We've received your order", {
    preview: "has been received", heading: "Order placed", before: "we've received your order", after: "and will check it shortly.",
    note: "We'll let you know once it's confirmed.",
  }),
  confirmed: (fulfillment) => ({
    subject: "Your order is confirmed",
    Component: (props) => createElement(OrderConfirmed, { ...props, pickup: fulfillment === "pickup" }),
  }),
  ready: (fulfillment) => fulfillment === "pickup"
    ? update("Your order is ready for pickup", {
        preview: "is ready for pickup", heading: "Ready for pickup", before: "your order", after: "is ready for you at the branch.",
        note: "Please bring your pickup PIN.",
      })
    : update("Your order is packed", {
        preview: "is packed", heading: "Order packed", before: "your order", after: "is packed and waiting for a rider.",
        note: "We'll let you know the moment it's out for delivery.",
      }),
  out_for_delivery: () => ({ subject: "Your order is on its way", Component: OrderOutForDelivery }),
  delivered: () => update("Your order has been delivered", {
    preview: "has been delivered", heading: "Delivered", before: "your order", after: "has been delivered.",
    note: "Thank you for ordering with us!",
  }),
  failed_delivery: () => update("We couldn't deliver your order", {
    preview: "could not be delivered", heading: "Delivery unsuccessful", before: "we couldn't deliver your order", after: "this time.",
    note: "Please contact the branch about your delivery.",
  }),
  collected: () => update("Your order has been collected", {
    preview: "has been collected", heading: "Order collected", before: "your order", after: "has been collected.",
    note: "Thank you for ordering with us!",
  }),
  cancelled: () => update("Your order has been cancelled", {
    preview: "has been cancelled", heading: "Order cancelled", before: "your order", after: "has been cancelled.",
    note: "If you have questions, please contact the branch.",
  }),
};

export async function sendOrderEmail(order: OrderRow, event: OrderNotifyEvent): Promise<void> {
  const customer = await prisma.customer.findUnique({
    where: { id: order.customerId },
    select: { userId: true, firstName: true, user: { select: { email: true } } },
  });
  const email = customer?.user.email;
  if (!email?.trim()) return; // defensive: no recipient address

  const { subject, Component } = EMAILS[event](order.fulfillment);
  const customerName = customer?.firstName ?? "there";
  try {
    const { id } = await sendEmail({ to: email, subject, react: createElement(Component, { orderNumber: order.number, customerName }) });
    await prisma.emailLog.create({ data: { toEmail: email, template: "order_confirmation", userId: customer!.userId, orderId: order.id, status: "sent", providerMessageId: id, sentAt: new Date() } });
  } catch (err) {
    await prisma.emailLog.create({ data: { toEmail: email, template: "order_confirmation", userId: customer!.userId, orderId: order.id, status: "failed", error: err instanceof Error ? err.message : String(err) } });
  }
}
