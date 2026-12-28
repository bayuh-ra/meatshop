'use client';

// A customer's copy of one order. Not a BIR official receipt, so it carries no tax figures.

import Link from 'next/link';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMyOrder } from '@/hooks/use-orders';
import { isDropped } from '@/lib/orders/picking';
import { cn } from '@/lib/utils';
import { CARD, itemDetail, LoadError, Loading, money, OrderStatusBadge, paymentText, placedText } from './order-parts';

export function ReceiptView({ id }: { id: string }) {
  const query = useMyOrder(id);
  const o = query.data;
  if (!o) return query.error ? <LoadError error={query.error} retry={() => query.refetch()} /> : <Loading />;
  const discount = o.storeDiscountCents + o.specialDiscountCents;

  return (
    <div className="mx-auto max-w-xl">
      <Link href={`/my-orders/${o.id}`} className="no-print inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">Back to the order</Link>
      <article className={cn(CARD, 'mt-1')}>
        <div className="text-center">
          <h1 className="text-lg font-semibold text-primary">Jovanne’s Meat Shop · {o.branch.name}</h1>
          {o.branch.address && <p className="text-xs text-muted-foreground">{o.branch.address}</p>}
          <p className="text-xs text-muted-foreground">{o.branch.phone}</p>
          <p className="mt-2 inline-block rounded border border-primary px-1.5 py-0.5 text-[11px] font-bold text-primary">NOT AN OFFICIAL RECEIPT</p>
        </div>
        <dl className="mt-4 space-y-1 text-sm">
          <Line label="Order">{o.number}</Line>
          <Line label="Date">{placedText(o)}</Line>
          <Line label="Customer">{o.customerName}</Line>
          <Line label={o.fulfillment === 'delivery' ? 'Delivery' : 'Pickup'}>{o.deliveryAddress?.line ?? o.branch.name}</Line>
          <Line label="Status"><OrderStatusBadge order={o} /></Line>
        </dl>
        <ul className="my-3 space-y-2 border-y border-dashed border-border py-3 text-sm">
          {o.orderItems.map((i) => {
            // Not charged, so it is crossed out and the list still adds up to the total.
            const dropped = isDropped(i.pickStatus);
            return (
              <li key={i.id}>
                <div className="flex justify-between gap-3">
                  <span className={cn('min-w-0', dropped && 'text-muted-foreground line-through')}>{i.productName}</span>
                  <span className={cn('shrink-0 tabular-nums', dropped && 'text-muted-foreground line-through')}>{money(i.lineSubtotalCents)}</span>
                </div>
                <p className="text-xs text-muted-foreground">{itemDetail(i)}</p>
                {dropped && <p className="text-xs font-semibold text-primary">Unavailable</p>}
              </li>
            );
          })}
        </ul>
        <dl className="space-y-1 text-sm">
          <Line label="Subtotal">{money(o.subtotalCents)}</Line>
          {o.cutFeesCents > 0 && <Line label="Cutting fees">{money(o.cutFeesCents)}</Line>}
          {o.fulfillment === 'delivery' && <Line label="Delivery fee">{money(o.deliveryFeeCents)}</Line>}
          {discount > 0 && <Line label="Discount">−{money(discount)}</Line>}
          <Line label="Total"><span className="text-base font-bold text-primary">{money(o.totalCents)}</span></Line>
          <Line label={paymentText(o)}><span className="capitalize">{o.status === 'cancelled' ? 'Nothing to pay' : o.paymentStatus.replace('_', ' ')}</span></Line>
          {o.refundedCents > 0 && <Line label="Refunded">{money(o.refundedCents)}</Line>}
        </dl>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          The BIR official receipt is issued by the branch upon {o.fulfillment === 'delivery' ? 'delivery' : 'pickup'}.
        </p>
      </article>
      <Button variant="outline" className="no-print mt-3 w-full" onClick={() => window.print()}>
        <Download className="h-4 w-4" aria-hidden /> Print or save as PDF
      </Button>
    </div>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right text-brand-ink">{children}</dd>
    </div>
  );
}
