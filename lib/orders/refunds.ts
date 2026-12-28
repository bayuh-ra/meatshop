// Refund rules shared by the server and the order page.
import type { OrderStatus, PaymentStatus, PickStatus } from '../../prisma/generated/enums';
import type { RefundInput } from '../../schema/refund';
import { isDropped } from './picking';

type RefundableOrder = { status: OrderStatus; paymentStatus: PaymentStatus };

/** The goods reached the customer, so the money was taken (rider, counter or in advance). */
const handedOver = (status: OrderStatus) => status === 'delivered' || status === 'collected';

/** Money can be refunded once an order is handed over, or when a cancelled order had been paid. */
export const canRefundOrder = ({ status, paymentStatus }: RefundableOrder): boolean =>
  handedOver(status) || (status === 'cancelled' && (paymentStatus === 'paid' || paymentStatus === 'partially_refunded'));

/** A cancelled order's stock already went back when it was cancelled. */
export const canRestockOrder = (status: OrderStatus): boolean => handedOver(status);

/**
 * Lines a refund may put back. Removed lines went back when the order was handed over, out-of-stock lines are
 * written off, and a line never marked picked is left to a stock count.
 */
export const isRestockable = (status: PickStatus): boolean => status === 'picked' || status === 'short';

export const showRefundPanel = (permissions: string[], order: RefundableOrder): boolean =>
  permissions.includes('orders:update') && canRefundOrder(order);

type Line = { id: string; pickStatus: PickStatus; finalPriceCents: number };
type PastRefund = { refundItems: { orderItemId: string; amountCents: number; restock: boolean }[] };

/**
 * What each line can still be refunded and whether it is already back in stock. A dropped line was never charged.
 * Refunds of a bare amount name no line, so the order's own remaining total still caps every refund.
 */
export function refundLines<T extends Line>(items: T[], refunds: PastRefund[]) {
  const past = refunds.flatMap((r) => r.refundItems);
  return items.map((item) => {
    const mine = past.filter((p) => p.orderItemId === item.id);
    const refunded = mine.reduce((sum, p) => sum + p.amountCents, 0);
    return {
      item,
      remainingCents: isDropped(item.pickStatus) ? 0 : Math.max(0, item.finalPriceCents - refunded),
      restocked: mine.some((p) => p.restock),
    };
  });
}

/** Pesos typed into a box as centavos, or null when it is not an amount above zero with at most two decimals. */
export function toCents(text: string): number | null {
  const value = text.trim();
  const cents = /^\d+(\.\d{1,2})?$/.test(value) ? Math.round(Number(value) * 100) : 0;
  return cents > 0 ? cents : null;
}

/** What the refund form holds. `picked` is the amount box of each ticked line, by item id. */
export type RefundDraft = {
  mode: 'items' | 'amount' | 'full';
  picked: Record<string, string>;
  amount: string;
  reason: string;
  restock: boolean;
  leftCents: number;
};

/** The request the form would send (without its idempotency key), or why it cannot be sent. */
export function refundDraft({ mode, picked, amount, reason, restock, leftCents }: RefundDraft):
  { request: Omit<RefundInput, 'idempotencyKey'> & { amountCents: number } } | { error: string } {
  const why = reason.trim();
  let body: { kind: 'full' | 'partial'; items?: { orderItemId: string; amountCents: number }[]; amountCents: number };
  if (mode === 'full') {
    body = { kind: 'full', amountCents: leftCents };
  } else if (mode === 'items') {
    const items = Object.entries(picked).map(([orderItemId, text]) => ({ orderItemId, amountCents: toCents(text) ?? 0 }));
    if (items.length === 0) return { error: 'Choose an item' };
    if (items.some((i) => i.amountCents === 0)) return { error: 'Enter an amount for each chosen item' };
    body = { kind: 'partial', items, amountCents: items.reduce((sum, i) => sum + i.amountCents, 0) };
  } else {
    const cents = toCents(amount);
    if (cents === null) return { error: 'Enter the amount, for example 150.00' };
    body = { kind: 'partial', amountCents: cents };
  }
  if (body.amountCents <= 0 || body.amountCents > leftCents) return { error: 'That is more than is left to refund' };
  if (!why) return { error: 'Say why you are refunding' };
  // Only goods that are named can go back.
  return { request: { ...body, reason: why, restock: mode !== 'amount' && restock } };
}
