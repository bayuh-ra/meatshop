'use client';

// DB-backed staff orders (thin spine). Separate from the demo order board at
// /internal/orders so the client demo stays intact. Lists real orders and runs
// the thin-spine transitions (confirm -> out for delivery -> delivered, + cancel)
// against /api/admin/orders; access is enforced by requirePermission('orders', ...).
import { toast } from 'sonner';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { EmptyState } from '@/components/common';
import { cn } from '@/lib/utils';
import { canTransition } from '@/lib/orders/transitions';
import { useOrders, useTransitionOrder, type OrderRow, type OrderStatus, type OrderTransition } from '@/hooks/use-orders';

const peso = (cents: number) => `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_LABEL: Partial<Record<OrderStatus, string>> = {
  placed: 'Placed', confirmed: 'Confirmed', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled',
};
const STATUS_PILL: Partial<Record<OrderStatus, string>> = {
  placed: 'bg-red-50 text-primary', confirmed: 'bg-orange-50 text-[#b4651c]', out_for_delivery: 'bg-blue-50 text-[#2c4f9e]',
  delivered: 'bg-green-50 text-[#2e6b3a]', cancelled: 'bg-stone-100 text-stone-600',
};
const ACTIONS: { to: OrderTransition; target: OrderStatus; label: string; danger?: boolean }[] = [
  { to: 'confirm', target: 'confirmed', label: 'Confirm' },
  { to: 'out_for_delivery', target: 'out_for_delivery', label: 'Out for delivery' },
  { to: 'delivered', target: 'delivered', label: 'Mark delivered' },
  { to: 'cancel', target: 'cancelled', label: 'Cancel', danger: true },
];

const customerName = (o: OrderRow) => (o.customer ? `${o.customer.firstName} ${o.customer.lastName}` : '—');
const itemCount = (o: OrderRow) => o.orderItems.reduce((n, i) => n + (i.soldByWeight ? 1 : i.quantity), 0);

export default function LiveOrdersPage() {
  const { data: orders, isLoading, isError } = useOrders();
  const transition = useTransitionOrder();

  const run = (o: OrderRow, to: OrderTransition) => {
    transition.mutate(
      { id: o.id, to },
      {
        onSuccess: (r) => toast.success(`${o.number}: ${STATUS_LABEL[r.order.status] ?? r.order.status}`),
        onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not update the order'),
      },
    );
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
                      {ACTIONS.filter((a) => canTransition(o.status, a.target)).map((a) => (
                        <button
                          key={a.to}
                          onClick={() => run(o, a.to)}
                          disabled={transition.isPending}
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
    </DashboardLayout>
  );
}
