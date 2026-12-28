'use client';

// One order: where it is, the PIN, the rider's first name, what was ordered, and cancelling while the shop allows it.

import { useState } from 'react';
import Link from 'next/link';
import { Check, CircleCheck, CircleX, Phone } from 'lucide-react';
import { FormDialog } from '@/components/forms/form-dialog';
import { Button } from '@/components/ui/button';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { useCancelMyOrder, useMyOrder } from '@/hooks/use-orders';
import { refusalMessage } from '@/lib/api-client';
import { fmtDateTime, STATUS_LABEL } from '@/lib/logic';
import { isOpenOrder } from '@/lib/orders/cancel-window';
import { isDropped } from '@/lib/orders/picking';
import { cn } from '@/lib/utils';
import { CANCEL_REASONS, type CancelReason } from '@/schema/orders';
import type { CustomerOrder } from '@/types/customer-order';
import { CARD, itemDetail, LoadError, Loading, money, OrderStatusBadge, paymentText, pinLabel, placedText } from './order-parts';

export function OrderView({ id, justPlaced }: { id: string; justPlaced: boolean }) {
  const query = useMyOrder(id);
  const cancelDialog = useFormDialog<never>();
  const cancel = useCancelMyOrder();
  const o = query.data;
  if (!o) return query.error ? <LoadError error={query.error} retry={() => query.refetch()} /> : <Loading />;
  const delivery = o.fulfillment === 'delivery';
  const open = isOpenOrder(o.status);

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      {justPlaced && o.status !== 'cancelled' && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900" role="status">
          <p className="flex items-center gap-2 font-semibold"><CircleCheck className="h-5 w-5" aria-hidden /> Order placed</p>
          <p className="text-sm">{o.branch.name} has your order.</p>
        </div>
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-brand-ink">Order {o.number}</h1>
          <p className="text-sm text-muted-foreground">Placed {placedText(o)} · {o.branch.name}</p>
        </div>
        <OrderStatusBadge order={o} />
      </div>
      {query.error && <p role="alert" className="text-sm text-destructive">We could not check for updates. What you see may be out of date.</p>}

      <dl className={cn(CARD, 'space-y-2 text-sm')}>
        <Row label={delivery ? 'Delivery time' : 'Pickup time'}>{o.slot}</Row>
        {delivery && o.deliveryAddress && <Row label="Deliver to">{o.deliveryAddress.line}</Row>}
        {!delivery && o.branch.address && <Row label="Pick up at">{o.branch.address}</Row>}
        {o.riderFirstName && <Row label="Rider">{o.riderFirstName}</Row>}
        {open && <Row label={pinLabel(o)}><span className="text-lg font-bold tracking-widest text-primary">{o.pickupPin}</span></Row>}
        <Row label={paymentText(o)}><span className="font-bold tabular-nums">{money(o.totalCents)}</span></Row>
      </dl>

      <Timeline order={o} />

      <section className={CARD} aria-labelledby="order-items">
        <h2 id="order-items" className="font-semibold text-brand-ink">Items</h2>
        <ul className="mt-2 divide-y divide-border">
          {o.orderItems.map((i) => {
            // Not charged, so it is crossed out and the list still adds up to the total.
            const dropped = isDropped(i.pickStatus);
            return (
              <li key={i.id} className="flex justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className={cn('block', dropped ? 'text-muted-foreground line-through' : 'text-brand-ink')}>{i.productName}</span>
                  <span className="block text-xs text-muted-foreground">{itemDetail(i)}{i.note && ` · “${i.note}”`}</span>
                  {dropped && <span className="block text-xs font-semibold text-primary">Unavailable</span>}
                </span>
                <span className={cn('shrink-0 tabular-nums', dropped && 'text-muted-foreground line-through')}>{money(i.lineSubtotalCents + i.cutFeeCents)}</span>
              </li>
            );
          })}
        </ul>
        <Link href={`/my-orders/${o.id}/receipt`} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">View receipt</Link>
      </section>

      <div className="flex flex-wrap gap-2">
        {o.branch.phone && (
          <Button asChild variant="outline">
            <a href={`tel:${o.branch.phone.replace(/[^\d+]/g, '')}`}><Phone className="h-4 w-4" aria-hidden /> Call the branch</a>
          </Button>
        )}
        {o.canCancel && <Button variant="outline" onClick={() => { cancel.reset(); cancelDialog.open(); }}>Cancel order</Button>}
      </div>

      <FormDialog isOpen={cancelDialog.isOpen} title={`Cancel ${o.number}?`} description="No payment has been collected for this order." onClose={cancelDialog.close}>
        <CancelForm
          sending={cancel.isPending}
          error={cancel.error ? refusalMessage(cancel.error) : undefined}
          onKeep={cancelDialog.close}
          onCancel={(reason) => cancel.mutate({ id: o.id, reason }, { onSuccess: cancelDialog.close })}
        />
      </FormDialog>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right text-brand-ink">{children}</dd>
    </div>
  );
}

/** The steps an order goes through, with the time each one was reached. */
function Timeline({ order: o }: { order: CustomerOrder }) {
  const steps = o.fulfillment === 'delivery'
    ? (['placed', 'confirmed', 'ready', 'out_for_delivery', 'delivered'] as const)
    : (['placed', 'confirmed', 'ready', 'collected'] as const);
  const at = (status: string) => o.orderEvents.findLast((e) => e.toStatus === status)?.createdAt;
  const reached = steps.findIndex((s) => s === o.status);
  const stopped = o.status === 'cancelled' || o.status === 'failed_delivery';
  const done = !isOpenOrder(o.status);

  return (
    <section className={CARD} aria-labelledby="order-status">
      <h2 id="order-status" className="mb-3 font-semibold text-brand-ink">Order status</h2>
      {stopped ? (
        <div className="flex items-start gap-2 text-sm text-brand-ink">
          <CircleX className="h-5 w-5 shrink-0 text-primary" aria-hidden />
          <div>
            <p className="font-semibold">{STATUS_LABEL[o.status]}{at(o.status) && ` · ${fmtDateTime(at(o.status)!)}`}</p>
            {o.status === 'failed_delivery' && <p className="text-muted-foreground">The branch will contact you to deliver it again.</p>}
            {o.cancelReason && <p className="text-muted-foreground">{o.cancelReason}</p>}
          </div>
        </div>
      ) : (
        <ol className="space-y-3">
          {steps.map((step, i) => {
            const passed = i < reached || (i === reached && done);
            const current = i === reached && !done;
            const time = passed || current ? at(step) : undefined;
            return (
              <li key={step} className="flex items-center gap-3 text-sm" aria-current={current ? 'step' : undefined}>
                <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2', passed ? 'border-primary bg-primary text-white' : current ? 'border-primary' : 'border-border')}>
                  {passed && <Check className="h-3.5 w-3.5" aria-hidden />}
                  {current && <span className="h-2 w-2 rounded-full bg-primary" />}
                </span>
                <span className={cn('flex-1', passed || current ? 'font-semibold text-brand-ink' : 'text-muted-foreground')}>{STATUS_LABEL[step]}</span>
                {time && <span className="text-xs text-muted-foreground">{fmtDateTime(time)}</span>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function CancelForm({ sending, error, onKeep, onCancel }: { sending: boolean; error?: string; onKeep: () => void; onCancel: (reason: CancelReason) => void }) {
  const [reason, setReason] = useState<CancelReason>(CANCEL_REASONS[0]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); onCancel(reason); }}>
      <fieldset className="space-y-2">
        <legend className="sr-only">Reason</legend>
        {CANCEL_REASONS.map((r) => (
          <label key={r} className={cn('flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 text-sm', reason === r ? 'border-primary bg-primary-soft' : 'border-border')}>
            <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} className="h-4 w-4 accent-primary" />
            {r}
          </label>
        ))}
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onKeep}>Keep order</Button>
        <Button type="submit" disabled={sending}>{sending ? 'Cancelling…' : 'Cancel order'}</Button>
      </div>
    </form>
  );
}
