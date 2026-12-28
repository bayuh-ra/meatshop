'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertTriangle, Bike, CheckCircle2, Clock, Columns3, HandCoins, List, Phone, Plus, Search,
  Snowflake, Store, Truck, X, CalendarDays,
} from 'lucide-react';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { moduleOn } from '@/lib/platform';
import { AccessDenied, EmptyState, inputClass, selectClass } from '@/components/common';
import { Checkbox } from '@/components/ui/checkbox';
import { useStore } from '@/contexts/store';
import { useNow } from '@/components/delivery/helpers';
import { AssignRiderDialog } from '@/components/delivery/assign-rider-dialog';
import { riderBlocked } from '@/components/delivery/ranking';
import { useIdentity } from '@/components/rbac/identity';
import { useOrders, useTransitionOrder, type OrderRow, type OrderStatus, type OrderTransition } from '@/hooks/use-orders';
import { useRiders } from '@/hooks/use-riders';
import { orderActions, type OrderActionKey } from '@/lib/orders/actions';
import { boardColumns, isSameManilaDay, runBoardAction, type BoardColumnKey } from '@/lib/orders/board';
import { fmtTime, timeAgo } from '@/lib/logic';
import { SETTING_DEFS } from '@/schema/settings';
import type { RiderRow } from '@/types/rider';
import { cn } from '@/lib/utils';
import { CardActions } from '@/app/internal/orders/_components/card-actions';
import { ReasonDialog } from '@/app/internal/orders/_components/reason-dialog';

// Jovanne's Meat Shop — Orders (order desk board + list), matching the approved design, on real orders.
// Access is enforced by requirePermission('orders', ...) on the API; the checks here only hide what would be refused.
const ICON = { strokeWidth: 1.75 };
const display = { fontFamily: 'var(--font-oswald)' } as const;
const peso = (cents: number) => `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pesoWhole = (cents: number) => `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

// The shop's default confirmation time. Branch overrides need settings:read, which order staff may not hold.
const TIMEOUT_MINS = Number(SETTING_DEFS.find((d) => d.key === 'confirmTimeoutMins')!.default);
const REFRESH_MS = 15_000;

const STATUS_LABEL: Record<OrderStatus, string> = {
  placed: 'Placed', awaiting_confirmation: 'Awaiting confirmation', confirmed: 'Confirmed', preparing: 'Preparing', ready: 'Ready',
  out_for_delivery: 'Out for delivery', delivered: 'Delivered', collected: 'Collected', failed_delivery: 'Delivery failed', cancelled: 'Cancelled',
};
const STATUS_PILL: Record<OrderStatus, string> = {
  placed: 'bg-red-50 text-primary', awaiting_confirmation: 'bg-red-50 text-primary', confirmed: 'bg-orange-50 text-[#b4651c]',
  preparing: 'bg-fuchsia-50 text-[#8b2f6e]', ready: 'bg-teal-50 text-[#1f6f6a]', out_for_delivery: 'bg-blue-50 text-[#2c4f9e]',
  delivered: 'bg-green-50 text-[#2e6b3a]', collected: 'bg-green-50 text-[#2e6b3a]', failed_delivery: 'bg-orange-50 text-orange-700',
  cancelled: 'bg-stone-100 text-stone-600',
};
// The statuses the lifecycle drives (lib/orders/transitions.ts).
const FILTER_STATUSES: OrderStatus[] = ['placed', 'confirmed', 'ready', 'out_for_delivery', 'failed_delivery', 'delivered', 'collected', 'cancelled'];
const CHANNEL_LABEL: Record<OrderRow['channel'], string> = { online: 'Online', walk_in: 'Walk-in', phone: 'Phone' };
const PAYMENT_METHOD_LABEL: Record<OrderRow['paymentMethod'], string> = {
  gcash: 'GCash', maya: 'Maya', card: 'Card', wallet: 'Wallet', cod: 'Cash on delivery', pay_at_pickup: 'Pay at pickup',
};
const PAY_STATUS: Record<OrderRow['paymentStatus'], [string, string]> = {
  unpaid: ['Unpaid', 'bg-amber-50 text-[#a0620f]'], partially_paid: ['Part paid', 'bg-amber-50 text-[#a0620f]'], paid: ['Paid', 'bg-green-50 text-[#2e6b3a]'],
  partially_refunded: ['Part refunded', 'bg-stone-100 text-stone-600'], refunded: ['Refunded', 'bg-stone-100 text-stone-600'], failed: ['Failed', 'bg-red-50 text-red-700'],
};

const customerName = (o: OrderRow) => (o.customer ? `${o.customer.firstName} ${o.customer.lastName}` : '—');
const itemCount = (o: OrderRow) => o.orderItems.reduce((n, i) => n + (i.soldByWeight ? 1 : i.quantity), 0);
const iso = (at: Date | string) => new Date(at).toISOString();
const owes = (o: OrderRow) => o.paymentStatus === 'unpaid' || o.paymentStatus === 'partially_paid';
function mmss(sec: number) {
  const a = Math.abs(Math.floor(sec));
  return `${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
}

export default function OrdersPage() {
  const s = useStore(); // Only for the platform module switches; no order data comes from it.
  const now = useNow(1000);
  const router = useRouter();
  const permissions = useIdentity()?.access?.permissions ?? [];
  const canRead = permissions.includes('orders:read');
  const canEdit = permissions.includes('orders:update');
  const canSeeSales = permissions.includes('reports:read');

  // Refreshed so the board follows what customers, other staff and riders have done.
  const { data: orders, isError } = useOrders(undefined, undefined, REFRESH_MS, canRead);
  const { data: riders } = useRiders();
  const transition = useTransitionOrder();

  const [view, setView] = useState<'board' | 'list'>('board');
  const [assignFor, setAssignFor] = useState<string | null>(null);
  const [reasonFor, setReasonFor] = useState<{ order: OrderRow; to: 'failed' | 'cancel' } | null>(null);
  const [q, setQ] = useState('');
  const [fStatus, setFStatus] = useState('all');
  const [fChannel, setFChannel] = useState('all');
  const [fFul, setFFul] = useState('all');
  const [fPay, setFPay] = useState('all');
  const [fDate, setFDate] = useState('today');
  const [fRider, setFRider] = useState('all');

  if (!canRead) {
    return <DashboardLayout title="Orders" eyebrow="Order desk" hideBranch><AccessDenied permission="orders:read" /></DashboardLayout>;
  }

  const all = orders ?? [];
  const today = new Date(now);
  const placedToday = all.filter((o) => isSameManilaDay(o.placedAt, today));
  const salesToday = placedToday.filter((o) => o.status !== 'cancelled').reduce((t, o) => t + o.totalCents - o.refundedCents, 0);
  const branchNames = [...new Set(all.map((o) => o.branch.name))];
  const assignOrder = all.find((o) => o.id === assignFor);
  const riderOf = (o: OrderRow) => riders?.find((r) => r.id === o.riderId);
  const showChannel = moduleOn(s, 'walkin');

  const move = (o: OrderRow, to: OrderTransition, reason?: string) => {
    transition.mutate(
      { id: o.id, to, reason },
      {
        onSuccess: (r) => {
          toast.success(`${o.number}: ${STATUS_LABEL[r.order.status]}`);
          setReasonFor(null);
        },
        onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not update the order'),
      },
    );
  };
  const act = (o: OrderRow, key: OrderActionKey) =>
    runBoardAction(o, key, {
      transition: (order, to) => move(order, to),
      openAssign: (order) => setAssignFor(order.id),
      openReason: (order, to) => setReasonFor({ order, to }),
      openCollect: (order) => router.push(`/internal/orders/${order.id}`),
    });

  // ---------- List view filtering ----------
  const listOrders = all.filter((o) => {
    if (fStatus !== 'all' && o.status !== fStatus) return false;
    if (fChannel !== 'all' && o.channel !== fChannel) return false;
    if (fFul !== 'all' && o.fulfillment !== fFul) return false;
    if (fPay !== 'all' && o.paymentStatus !== fPay) return false;
    if (fRider !== 'all' && (fRider === 'none' ? !!o.riderId : o.riderId !== fRider)) return false;
    if (fDate === 'today' && !isSameManilaDay(o.placedAt, today)) return false;
    if (fDate === '7d' && now - new Date(o.placedAt).getTime() > 7 * 86400000) return false;
    if (q.trim()) {
      const t = q.trim().toLowerCase();
      const mobile = (o.customer?.mobile ?? '').replace(/\s/g, '');
      if (!o.number.toLowerCase().includes(t) && !customerName(o).toLowerCase().includes(t) && !mobile.includes(t.replace(/\s/g, ''))) return false;
    }
    return true;
  });

  // Column sub-lines
  const colSub = (key: BoardColumnKey, list: OrderRow[]) => {
    if (key === 'awaiting') {
      const late = list.filter((o) => (now - new Date(o.placedAt).getTime()) / 60000 >= TIMEOUT_MINS).length;
      return late ? { text: `${late} past the ${TIMEOUT_MINS}-min limit`, warn: true } : { text: `Confirm within ${TIMEOUT_MINS} min`, warn: false };
    }
    if (key === 'preparing') return { text: `${list.length} still to pack`, warn: false };
    if (key === 'ready') {
      const n = list.filter((o) => o.fulfillment === 'delivery' && !o.riderId).length;
      return n ? { text: `${n} need${n === 1 ? 's' : ''} a rider`, warn: true } : { text: 'All handled', warn: false };
    }
    if (key === 'out') {
      const cod = list.filter((o) => o.paymentMethod === 'cod' && owes(o)).length;
      const failed = list.filter((o) => o.status === 'failed_delivery').length;
      return { text: failed ? `${failed} failed attempt${failed === 1 ? '' : 's'}` : `${cod} cash on delivery`, warn: failed > 0 };
    }
    return { text: `${list.filter((o) => o.status === 'cancelled').length} cancelled`, warn: false };
  };

  return (
    // The top bar's branch switcher belongs to the demo data; the API already limits staff to their own branch.
    <DashboardLayout title="Orders" eyebrow="Order desk" hideBranch>
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between mb-5 md:mb-6">
        <div className="min-w-0">
          {branchNames.length > 0 && (
            <p className="text-xs md:text-sm font-semibold uppercase tracking-[0.12em] text-primary">{branchNames.length === 1 ? branchNames[0] : 'All branches'}</p>
          )}
          <h1 className="mt-1 text-4xl md:text-5xl font-bold uppercase leading-none text-[#1d1716]" style={display}>Orders</h1>
          <p className="mt-2 text-sm text-gray-600">Confirm new orders within {TIMEOUT_MINS} minutes · {placedToday.length} orders today</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canSeeSales && (
            <div className="inline-flex items-center gap-3 h-11 px-4 rounded-xl bg-brand-ink text-white">
              <span className="uppercase tracking-[0.15em] text-xs text-[#e0b38c]" style={display}>Sales today</span>
              <span className="text-2xl font-bold text-primary tabular-nums" style={display}>₱{Math.round(salesToday / 100).toLocaleString('en-PH')}</span>
            </div>
          )}
          <div className="inline-flex rounded-xl bg-[#ece4dd] p-1">
            <button onClick={() => setView('board')} className={cn('h-9 px-4 rounded-lg text-sm inline-flex items-center gap-2', view === 'board' ? 'bg-white shadow-sm font-semibold text-[#1d1716]' : 'text-gray-600')}><Columns3 className="w-4 h-4" {...ICON} />Board</button>
            <button onClick={() => setView('list')} className={cn('h-9 px-4 rounded-lg text-sm inline-flex items-center gap-2', view === 'list' ? 'bg-white shadow-sm font-semibold text-[#1d1716]' : 'text-gray-600')}><List className="w-4 h-4" {...ICON} />List</button>
          </div>
          {permissions.includes('orders:create') && moduleOn(s, 'walkin') && (
            <button onClick={() => router.push('/internal/orders/new')} className="inline-flex items-center gap-2 h-11 px-4 rounded-xl bg-[#d6202a] hover:bg-primary text-white text-sm font-semibold"><Plus className="w-4 h-4" />New order</button>
          )}
        </div>
      </div>

      {isError && !orders ? (
        <EmptyState title="Could not load orders" sub="You may not have access, or the server returned an error." />
      ) : !orders ? (
        <p className="text-sm text-gray-500 py-10 text-center">Loading orders…</p>
      ) : view === 'board' ? (
        /* Phones: columns swipe sideways. Tablets: 2 columns. Desktop: all 5. */
        <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-1 px-1 md:mx-0 md:px-0 md:pb-0 md:grid md:gap-4 md:grid-cols-2 xl:grid-cols-5 md:overflow-visible items-start">
          {boardColumns(all, today).map((col) => {
            const sub = colSub(col.key, col.orders);
            return (
              <section key={col.key} className="rounded-2xl bg-[#efe8e2] p-3 min-h-[220px] w-[86%] max-w-[340px] shrink-0 snap-start md:w-auto md:max-w-none md:min-w-0">
                <div className="px-1 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: col.dot }} />
                    <h2 className="text-xl font-medium text-[#1d1716] truncate" style={display}>{col.title}</h2>
                    <span className="min-w-6 h-6 px-1.5 rounded-full bg-white text-xs font-semibold text-gray-700 flex items-center justify-center">{col.orders.length}</span>
                  </div>
                  <p className={cn('mt-0.5 pl-[18px] text-sm', sub.warn ? 'text-primary' : 'text-gray-500')}>{sub.text}</p>
                </div>
                <div className="space-y-3">
                  {col.orders.length === 0 && <p className="text-sm text-gray-400 text-center py-10">No orders</p>}
                  {col.orders.map((o) => (
                    <OrderCard key={o.id} o={o} now={now} rider={riderOf(o)} blockedRider={riderBlocked(riders, o)}
                      branchName={branchNames.length > 1 ? o.branch.name : undefined}
                      canEdit={canEdit} showChannel={showChannel} pending={transition.isPending} onAct={(key) => act(o, key)} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <section className="rounded-2xl bg-[#fffdfb] border border-[#eadfd6] overflow-hidden">
          <div className="p-4 md:p-5 flex flex-wrap items-center gap-2 border-b border-[#f0e8e2]">
            <div className="relative w-full sm:w-auto">
              <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" {...ICON} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Order no., customer or mobile" className={cn(inputClass, 'pl-8 w-full sm:w-64')} />
            </div>
            <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={selectClass}>
              <option value="all">All statuses</option>
              {FILTER_STATUSES.map((k) => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}
            </select>
            {showChannel && (
              <select value={fChannel} onChange={(e) => setFChannel(e.target.value)} className={selectClass}>
                <option value="all">All channels</option>
                {Object.entries(CHANNEL_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            )}
            <select value={fFul} onChange={(e) => setFFul(e.target.value)} className={selectClass}>
              <option value="all">Delivery &amp; pickup</option>
              <option value="delivery">Delivery</option>
              <option value="pickup">Pickup</option>
            </select>
            <select value={fPay} onChange={(e) => setFPay(e.target.value)} className={selectClass}>
              <option value="all">Any payment status</option>
              {Object.entries(PAY_STATUS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <select value={fRider} onChange={(e) => setFRider(e.target.value)} className={selectClass}>
              <option value="all">Any rider</option>
              <option value="none">No rider</option>
              {riders?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select value={fDate} onChange={(e) => setFDate(e.target.value)} className={selectClass}>
              <option value="today">Today</option>
              <option value="7d">Last 7 days</option>
              <option value="all">All dates</option>
            </select>
            <span className="ml-auto text-sm text-gray-500">{listOrders.length} orders</span>
          </div>
          {listOrders.length === 0 ? (
            <EmptyState title="No orders match these filters" sub="Try clearing a filter or widening the date range." icon={<Search className="w-8 h-8" {...ICON} />} />
          ) : (
            <>
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#f6f0eb] text-[11px] uppercase tracking-wider text-gray-500">
                      <th className="text-left font-semibold py-2.5 pl-5">Order</th>
                      <th className="text-left font-semibold py-2.5">Customer</th>
                      <th className="text-left font-semibold py-2.5">Fulfillment</th>
                      <th className="text-left font-semibold py-2.5">Status</th>
                      <th className="text-left font-semibold py-2.5">Payment</th>
                      <th className="text-left font-semibold py-2.5">Rider</th>
                      <th className="text-right font-semibold py-2.5">Total</th>
                      <th className="text-right font-semibold py-2.5 pr-5">Placed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f0e8e2]">
                    {listOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-[#fbf7f3] cursor-pointer" onClick={() => router.push(`/internal/orders/${o.id}`)}>
                        <td className="py-3 pl-5 font-bold text-primary whitespace-nowrap">{o.number}</td>
                        <td className="py-3"><p className="font-medium text-[#1d1716]">{customerName(o)}</p><p className="text-xs text-gray-500">{o.customer?.mobile}</p></td>
                        <td className="py-3"><span className="inline-flex flex-wrap items-center gap-1.5"><FulfillPill o={o} />{o.coldChain && <ColdPill />}</span></td>
                        <td className="py-3"><StatusPill status={o.status} /></td>
                        <td className="py-3"><PayChip status={o.paymentStatus} /><p className="text-[11px] text-gray-500 mt-0.5">{PAYMENT_METHOD_LABEL[o.paymentMethod]}</p></td>
                        <td className="py-3 text-gray-600">{riderOf(o)?.name ?? '—'}</td>
                        <td className="py-3 text-right font-bold tabular-nums">{peso(o.totalCents)}</td>
                        <td className="py-3 pr-5 text-right text-gray-500 whitespace-nowrap">{isSameManilaDay(o.placedAt, today) ? fmtTime(iso(o.placedAt)) : new Date(o.placedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}<br /><span className="text-xs">{timeAgo(iso(o.placedAt))}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="lg:hidden divide-y divide-[#f0e8e2]">
                {listOrders.map((o) => (
                  <li key={o.id}>
                    <Link href={`/internal/orders/${o.id}`} className="block px-4 py-3.5 hover:bg-[#fbf7f3]">
                      <div className="flex items-baseline justify-between gap-2">
                        <p><span className="font-bold text-primary">{o.number}</span> <span className="text-sm text-gray-500 ml-1">{timeAgo(iso(o.placedAt))}</span></p>
                        <p className="font-bold tabular-nums">{peso(o.totalCents)}</p>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="font-medium text-[#1d1716] truncate">{customerName(o)}</p>
                        <PayChip status={o.paymentStatus} />
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        <StatusPill status={o.status} />
                        <FulfillPill o={o} />
                        {o.coldChain && <ColdPill />}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {assignOrder && <AssignRiderDialog key={assignOrder.id} order={assignOrder} onClose={() => setAssignFor(null)} />}
      {reasonFor && (
        <ReasonDialog key={`${reasonFor.order.id}-${reasonFor.to}`} to={reasonFor.to} number={reasonFor.order.number}
          pending={transition.isPending} onClose={() => setReasonFor(null)} onSubmit={(reason) => move(reasonFor.order, reasonFor.to, reason)} />
      )}
    </DashboardLayout>
  );
}

// ---------------- pieces ----------------
function FulfillPill({ o }: { o: OrderRow }) {
  const C = o.fulfillment === 'delivery' ? Truck : Store;
  return (
    <span className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-[#f3ece6] text-xs font-medium text-gray-700 whitespace-nowrap">
      <C className="w-3.5 h-3.5" {...ICON} />{o.fulfillment === 'delivery' ? 'Delivery' : 'Pickup'}
    </span>
  );
}
function ColdPill() {
  return <span className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-sky-50 text-xs font-medium text-[#1f5f78] whitespace-nowrap"><Snowflake className="w-3.5 h-3.5" {...ICON} />Cold chain</span>;
}
function StatusPill({ status }: { status: OrderStatus }) {
  return <span className={cn('inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-xs font-medium whitespace-nowrap', STATUS_PILL[status])}><span className="w-1.5 h-1.5 rounded-full bg-current" />{STATUS_LABEL[status]}</span>;
}
function PayChip({ status }: { status: OrderRow['paymentStatus'] }) {
  const [label, cls] = PAY_STATUS[status];
  return <span className={cn('inline-flex items-center h-6 px-2 rounded-md text-xs font-medium whitespace-nowrap', cls)}>{label}</span>;
}

function OrderCard({ o, now, rider, blockedRider, branchName, canEdit, showChannel, pending, onAct }: {
  o: OrderRow; now: number; rider?: RiderRow; blockedRider: boolean; branchName?: string;
  canEdit: boolean; showChannel: boolean; pending: boolean; onAct: (key: OrderActionKey) => void;
}) {
  const [bagOk, setBagOk] = useState(false);
  const awaiting = o.status === 'placed';
  const remainingSec = TIMEOUT_MINS * 60 - (now - new Date(o.placedAt).getTime()) / 1000;
  const overdue = awaiting && remainingSec <= 0;
  const warning = awaiting && !overdue && remainingSec < (TIMEOUT_MINS * 60) / 2;
  // A reminder for the packer before "Mark ready"; the tick is not saved.
  const needsBag = canEdit && o.status === 'confirmed' && o.coldChain;
  const actions = canEdit ? orderActions({ ...o, riderBlocked: blockedRider }) : [];
  const delivery = o.fulfillment === 'delivery';
  const done = o.status === 'delivered' || o.status === 'collected' || o.status === 'cancelled';
  const n = itemCount(o);

  return (
    <article className={cn('bg-white rounded-xl border p-4 shadow-sm hover:shadow-md transition-shadow', overdue ? 'border-red-200 new-order-flash' : 'border-[#eadfd6]')}>
      <Link href={`/internal/orders/${o.id}`} className="block group">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-primary group-hover:underline">{o.number}</span>
          <span className="text-xs text-gray-500 inline-flex items-center gap-1 whitespace-nowrap"><Clock className="w-3.5 h-3.5" {...ICON} />{timeAgo(iso(o.placedAt))}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2 mt-1">
          <p className="text-base font-semibold text-[#1d1716] truncate">{customerName(o)}</p>
          <p className="text-base font-bold tabular-nums shrink-0">{pesoWhole(o.totalCents)}</p>
        </div>
        {branchName && <p className="text-xs text-gray-500">{branchName}</p>}
        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
          <FulfillPill o={o} />
          {o.coldChain && <ColdPill />}
          {showChannel && o.channel !== 'online' && <span className="inline-flex items-center h-7 px-2.5 rounded-full bg-violet-50 text-xs font-medium text-violet-700">{CHANNEL_LABEL[o.channel]}</span>}
        </div>
        <div className="flex items-center justify-between gap-2 mt-2.5 text-sm text-gray-600">
          <span className="inline-flex items-center gap-1.5"><CalendarDays className="w-4 h-4 text-gray-400" {...ICON} />{o.slot ? `${o.slot} · ` : ''}{n} item{n !== 1 ? 's' : ''}</span>
          <PayChip status={o.paymentStatus} />
        </div>
      </Link>

      {awaiting && (
        <div className={cn('mt-3 rounded-lg px-3 py-2 text-sm font-medium flex items-center gap-2', overdue ? 'bg-red-50 text-primary' : warning ? 'bg-amber-50 text-amber-800' : 'bg-[#f6f0eb] text-gray-700')}>
          {overdue ? <AlertTriangle className="w-4 h-4 shrink-0" {...ICON} /> : <Clock className="w-4 h-4 shrink-0" {...ICON} />}
          {overdue ? `Overdue ${mmss(remainingSec)}` : `Confirm within ${mmss(remainingSec)}`}
        </div>
      )}

      {needsBag && (
        <label className="mt-3 flex items-center gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm font-medium text-[#1f5f78] cursor-pointer">
          <Checkbox checked={bagOk} onCheckedChange={(v) => setBagOk(v === true)} className="bg-white" />
          Packed in insulated bag with ice packs
        </label>
      )}

      {o.status === 'ready' && !delivery && owes(o) && (
        <p className="mt-3 text-sm font-medium text-[#a0620f] inline-flex items-center gap-1.5"><HandCoins className="w-4 h-4" {...ICON} />Collect {pesoWhole(o.amountDueCents)} at the counter</p>
      )}
      {o.status === 'ready' && delivery && !o.riderId && (
        <p className="mt-3 text-sm font-medium text-primary inline-flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" {...ICON} />No rider assigned yet</p>
      )}
      {blockedRider && !done && (
        <p className="mt-3 text-sm font-medium text-primary inline-flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" {...ICON} />This rider can no longer deliver</p>
      )}
      {delivery && o.riderId && !done && (
        <div className="mt-3 rounded-lg bg-[#eef3fb] px-3 py-2.5 flex items-center gap-3">
          <span className="w-9 h-9 rounded-full bg-[#2c4f9e] text-white flex items-center justify-center shrink-0"><Bike className="w-4 h-4" {...ICON} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#1d2f5e] truncate">{rider?.name ?? 'Rider assigned'}</p>
            <p className="text-xs text-[#2c4f9e]">{o.paymentMethod === 'cod' && owes(o) ? `Collect ${pesoWhole(o.amountDueCents)} cash` : o.paymentStatus === 'paid' ? 'Prepaid — nothing to collect' : PAYMENT_METHOD_LABEL[o.paymentMethod]}</p>
          </div>
          {rider?.phone && <a href={`tel:${rider.phone.replace(/\s/g, '')}`} className="w-9 h-9 rounded-full bg-white text-[#2c4f9e] flex items-center justify-center shrink-0 shadow-sm" aria-label={`Call ${rider.name}`}><Phone className="w-4 h-4" {...ICON} /></a>}
        </div>
      )}

      {actions.length > 0 && (
        <CardActions number={o.number} actions={actions} placed={awaiting} pending={pending} blocked={needsBag && !bagOk} onAct={onAct} />
      )}

      {done && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className={cn('inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-xs font-semibold', STATUS_PILL[o.status])}>
            {o.status === 'cancelled' ? <X className="w-3.5 h-3.5" {...ICON} /> : <CheckCircle2 className="w-3.5 h-3.5" {...ICON} />}{STATUS_LABEL[o.status]}
          </span>
          {o.status === 'cancelled' && o.cancelReason && <span className="text-sm text-gray-500 truncate">{o.cancelReason}</span>}
        </div>
      )}
    </article>
  );
}
