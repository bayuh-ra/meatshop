'use client';

// The logged-in customer's orders: the ones still on their way first, then the history.

import Link from 'next/link';
import { useMyOrders } from '@/hooks/use-orders';
import { isOpenOrder } from '@/lib/orders/cancel-window';
import type { CustomerOrder } from '@/types/customer-order';
import { CARD, LoadError, Loading, money, OrderStatusBadge, placedText } from './order-parts';

export function OrdersView() {
  const orders = useMyOrders();
  if (orders.isPending) return <Loading />;
  if (orders.error) return <LoadError error={orders.error} retry={() => orders.refetch()} />;

  const open = orders.data.filter((o) => isOpenOrder(o.status));
  const past = orders.data.filter((o) => !isOpenOrder(o.status));

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-[26px] font-semibold text-brand-ink md:text-[32px]">My orders</h1>
      {orders.data.length === 0 && (
        <div className={`${CARD} mt-5 py-14 text-center`}>
          <p className="font-semibold text-brand-ink">No orders yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Your orders will show up here once you check out.</p>
          <Link href="/" className="mt-5 inline-flex h-11 items-center rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">
            Start shopping
          </Link>
        </div>
      )}
      <Section title="In progress" orders={open} />
      <Section title="Order history" orders={past} />
    </div>
  );
}

function Section({ title, orders }: { title: string; orders: CustomerOrder[] }) {
  if (!orders.length) return null;
  return (
    <section className="mt-6" aria-label={title}>
      <h2 className="mb-2 text-lg font-semibold text-brand-ink">{title}</h2>
      <ul className="space-y-3">
        {orders.map((o) => (
          <li key={o.id} className={CARD}>
            <Link href={`/my-orders/${o.id}`} className="block">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-bold text-brand-ink">{o.number}</span>
                  <span className="block text-xs text-muted-foreground">
                    {placedText(o)} · {o.fulfillment === 'delivery' ? 'Delivery' : 'Pickup'} · {o.branch.name}
                  </span>
                </span>
                <OrderStatusBadge order={o} />
              </span>
              <span className="mt-2 flex items-end justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-muted-foreground">{o.orderItems.map((i) => i.productName).join(', ')}</span>
                <span className="shrink-0 font-bold tabular-nums text-brand-ink">{money(o.totalCents)}</span>
              </span>
            </Link>
            <Link href={`/my-orders/${o.id}/receipt`} className="mt-1 inline-flex min-h-9 items-center text-sm font-semibold text-primary hover:underline">
              Receipt
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
