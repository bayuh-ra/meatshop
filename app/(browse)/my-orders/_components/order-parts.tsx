// Small pieces shared by the My orders list, the order page and the receipt.

import Link from 'next/link';
import { StatusBadge } from '@/components/common';
import { errorMessage, ApiError } from '@/lib/api-client';
import { fmtDateTime, peso } from '@/lib/logic';
import type { CustomerOrder, CustomerOrderItem } from '@/types/customer-order';

export const CARD = 'rounded-xl border border-border bg-card p-4 md:p-5';

export const money = (cents: number) => peso(cents / 100);
export const placedText = (o: CustomerOrder) => fmtDateTime(o.placedAt);
export const paymentText = (o: CustomerOrder) => (o.paymentMethod === 'cod' ? 'Cash on delivery' : 'Pay at pickup');
export const pinLabel = (o: CustomerOrder) => (o.fulfillment === 'delivery' ? 'Delivery PIN (give it to the rider)' : 'Pickup PIN');

/** "2 × 0.5 kg · Cubes" */
export function itemDetail(i: CustomerOrderItem) {
  const grams = i.actualWeightG ?? i.estWeightG;
  // estWeightG is the weight of the whole line.
  const amount = i.soldByWeight && grams ? `${i.quantity} pc · ${Number((grams / 1000).toFixed(3))} kg` : `× ${i.quantity}`;
  return i.cutName ? `${amount} · ${i.cutName}` : amount;
}

export const OrderStatusBadge = ({ order }: { order: CustomerOrder }) => <StatusBadge status={order.status} />;

export function StaffNotice() {
  return <p className="py-16 text-center text-muted-foreground">Staff accounts have no orders here. Log in with a customer account.</p>;
}

export function Loading() {
  return <p className="py-16 text-center text-muted-foreground">Loading…</p>;
}

export function LoadError({ error, retry }: { error: Error; retry: () => void }) {
  if (error instanceof ApiError && error.status === 404) {
    return (
      <div className="py-16 text-center">
        <p className="font-semibold text-brand-ink">Order not found</p>
        <Link href="/my-orders" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">See my orders</Link>
      </div>
    );
  }
  return (
    <p role="alert" className="py-16 text-center text-sm text-destructive">
      {errorMessage(error)} <button type="button" className="underline" onClick={retry}>Try again</button>
    </p>
  );
}
