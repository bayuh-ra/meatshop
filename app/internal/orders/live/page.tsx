'use client';

// DB-backed staff orders (thin spine). Separate from the demo order board at
// /internal/orders so the client demo stays intact. Lists real orders and offers the next
// steps for each (lib/orders/actions.ts); access is enforced by requirePermission('orders', ...).
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { EmptyState } from '@/components/common';
import { cn } from '@/lib/utils';
import { orderActions, type OrderActionKey } from '@/lib/orders/actions';
import { AssignRiderDialog } from '@/components/delivery/assign-rider-dialog';
import { riderBlocked } from '@/components/delivery/ranking';
import { useRiders } from '@/hooks/use-riders';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useOrders, useTransitionOrder, type OrderRow, type OrderStatus, type OrderTransition } from '@/hooks/use-orders';

const peso = (cents: number) => `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_LABEL: Partial<Record<OrderStatus, string>> = {
  placed: 'Placed', confirmed: 'Confirmed', ready: 'Ready', out_for_delivery: 'Out for delivery', delivered: 'Delivered',
  collected: 'Collected', failed_delivery: 'Delivery failed', cancelled: 'Cancelled',
};
const STATUS_PILL: Partial<Record<OrderStatus, string>> = {
  placed: 'bg-red-50 text-primary', confirmed: 'bg-orange-50 text-[#b4651c]', ready: 'bg-amber-50 text-[#8a6100]',
  out_for_delivery: 'bg-blue-50 text-[#2c4f9e]', delivered: 'bg-green-50 text-[#2e6b3a]', collected: 'bg-green-50 text-[#2e6b3a]',
  failed_delivery: 'bg-red-50 text-primary', cancelled: 'bg-stone-100 text-stone-600',
};
const customerName = (o: OrderRow) => (o.customer ? `${o.customer.firstName} ${o.customer.lastName}` : '—');
const itemCount = (o: OrderRow) => o.orderItems.reduce((n, i) => n + (i.soldByWeight ? 1 : i.quantity), 0);

export default function LiveOrdersPage() {
  // Refreshed so the buttons follow what other staff and riders have done.
  const { data: orders, isLoading, isError } = useOrders(undefined, undefined, 15_000);
  const { data: riders } = useRiders();
  const transition = useTransitionOrder();
  const router = useRouter();

  const [assignFor, setAssignFor] = useState<string | null>(null);
  const [reasonFor, setReasonFor] = useState<{ order: OrderRow; to: 'failed' | 'cancel' } | null>(null);
  const assignOrder = orders?.find((o) => o.id === assignFor);

  const run = (o: OrderRow, to: OrderTransition, reason?: string) => {
    transition.mutate(
      { id: o.id, to, reason },
      {
        onSuccess: (r) => {
          toast.success(`${o.number}: ${STATUS_LABEL[r.order.status] ?? r.order.status}`);
          setReasonFor(null);
        },
        onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not update the order'),
      },
    );
  };

  const act = (o: OrderRow, key: OrderActionKey) => {
    if (key === 'assign') setAssignFor(o.id);
    else if (key === 'failed' || key === 'cancel') setReasonFor({ order: o, to: key });
    // The order page asks for the customer's pickup PIN.
    else if (key === 'collected') router.push(`/internal/orders/${o.id}`);
    else run(o, key);
  };

  return (
    <DashboardLayout title="Orders (live)" eyebrow="Order desk">
      {isError ? (
        <EmptyState title="Could not load orders" sub="You may not have access, or the server returned an error." />
      ) : isLoading ? (
        <p className="text-sm text-gray-500 py-10 text-center">Loading orders…</p>
      ) : !orders || orders.length === 0 ? (
        <EmptyState title="No orders yet" sub="Orders placed by customers appear here." />
      ) : (
        <section className="rounded-2xl bg-[#fffdfb] border border-[#eadfd6] overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#f6f0eb] text-[11px] uppercase tracking-wider text-gray-500">
                <th className="text-left font-semibold py-2.5 pl-5">Order</th>
                <th className="text-left font-semibold py-2.5">Customer</th>
                <th className="text-left font-semibold py-2.5">Status</th>
                <th className="text-right font-semibold py-2.5">Total</th>
                <th className="text-right font-semibold py-2.5 pr-5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0e8e2]">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-[#fbf7f3]">
                  <td className="py-3 pl-5">
                    <p className="font-bold text-primary whitespace-nowrap">{o.number}</p>
                    <p className="text-xs text-gray-500">{o.fulfillment === 'delivery' ? 'Delivery' : 'Pickup'} · {itemCount(o)} item{itemCount(o) !== 1 ? 's' : ''}</p>
                  </td>
                  <td className="py-3">
                    <p className="font-medium text-[#1d1716]">{customerName(o)}</p>
                    {o.customer?.mobile && <p className="text-xs text-gray-500">{o.customer.mobile}</p>}
                  </td>
                  <td className="py-3">
                    <span className={cn('inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-xs font-medium whitespace-nowrap', STATUS_PILL[o.status])}>
                      <span className="w-1.5 h-1.5 rounded-full bg-current" />{STATUS_LABEL[o.status] ?? o.status}
                    </span>
                  </td>
                  <td className="py-3 text-right font-bold tabular-nums">{peso(o.totalCents)}</td>
                  <td className="py-3 pr-5">
                    <div className="flex flex-wrap justify-end gap-2">
                      {orderActions({ ...o, riderBlocked: riderBlocked(riders, o) }).map((a) => (
                        <button
                          key={a.key}
                          onClick={() => act(o, a.key)}
                          disabled={a.disabled || transition.isPending}
                          title={a.disabled ? 'Assign a rider first' : undefined}
                          className={cn(
                            'h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center disabled:opacity-50',
                            a.danger ? 'border border-[#e3d6cc] bg-white text-[#1d1716] hover:bg-background' : 'bg-[#d6202a] hover:bg-primary text-white',
                          )}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {assignOrder && <AssignRiderDialog key={assignOrder.id} order={assignOrder} onClose={() => setAssignFor(null)} />}
      {reasonFor && (
        <ReasonDialog key={`${reasonFor.order.id}-${reasonFor.to}`} {...REASON_COPY[reasonFor.to]} number={reasonFor.order.number}
          pending={transition.isPending} onClose={() => setReasonFor(null)} onSubmit={(reason) => run(reasonFor.order, reasonFor.to, reason)} />
      )}
    </DashboardLayout>
  );
}

const REASON_COPY = {
  failed: { title: 'Mark delivery failed', help: 'Say why, so it can be re-dispatched.', placeholder: 'e.g. No one home', confirm: 'Mark failed' },
  cancel: { title: 'Cancel order', help: 'This cannot be undone. The items go back into stock, even if the order is already on the road.', placeholder: 'e.g. Customer changed their mind', confirm: 'Cancel order' },
};

/** Moves that need a reason, which is kept on the order's history. */
function ReasonDialog({ title, help, placeholder, confirm, number, pending, onClose, onSubmit }: (typeof REASON_COPY)['failed'] & {
  number: string; pending: boolean; onClose: () => void; onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md w-[calc(100%-1.5rem)] p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{title} · {number}</DialogTitle>
          <DialogDescription>{help}</DialogDescription>
        </DialogHeader>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus aria-label="Reason" placeholder={placeholder} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Back</Button>
          <Button disabled={pending || !reason.trim()} onClick={() => onSubmit(reason.trim())}>{confirm}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
