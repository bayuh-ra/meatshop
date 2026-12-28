'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, Clock, MapPin, Phone, Printer, Scissors, Snowflake, StickyNote, Store, Truck, Wallet, XCircle,
} from 'lucide-react';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { AccessDenied, EmptyState, Panel } from '@/components/common';
import { useNow } from '@/components/delivery/helpers';
import { AssignRiderDialog } from '@/components/delivery/assign-rider-dialog';
import { riderBlocked } from '@/components/delivery/ranking';
import { useIdentity } from '@/components/rbac/identity';
import { useOrder, useTransitionOrder, type OrderRow, type OrderTransition } from '@/hooks/use-orders';
import { useRiders } from '@/hooks/use-riders';
import { ApiError, refusalMessage } from '@/lib/api-client';
import { fmtDateTime, fmtTime, isToday, timeAgo } from '@/lib/logic';
import { orderActions, type OrderActionKey } from '@/lib/orders/actions';
import { runBoardAction } from '@/lib/orders/board';
import { showCollectPanel } from '@/lib/orders/collect';
import { isDropped, PICK_LABEL, printModes, type PrintMode } from '@/lib/orders/picking';
import { showRefundPanel } from '@/lib/orders/refunds';
import { SETTING_DEFS } from '@/schema/settings';
import { cn } from '@/lib/utils';
import { ReasonDialog } from '@/app/internal/orders/_components/reason-dialog';
import {
  Banner, BannerActions, BannerLayout, Card, CardTitle, DarkChip, ICON, LightButton, OSWALD, PAY_LINE, PAY_SHORT, PAY_STATE, PayRow,
  STATUS_LABEL, STATUS_PILL, Tag, Timeline, clock, initials, orderTimeline,
} from '@/app/internal/orders/[id]/_components/parts';
import { CollectPanel } from '@/app/internal/orders/[id]/_components/collect-panel';
import { PickingPanel } from '@/app/internal/orders/[id]/_components/picking-panel';
import { PrintView } from '@/app/internal/orders/[id]/_components/print-view';
import { RefundPanel } from '@/app/internal/orders/[id]/_components/refund-panel';
import { RiderStrip } from '@/app/internal/orders/[id]/_components/rider';
import { StageActions } from '@/app/internal/orders/[id]/_components/stage-actions';

// One order on real data. Access is enforced by requirePermission('orders', ...) on the API; the checks here
// only hide what would be refused.

// The shop's default confirmation time. Branch overrides need settings:read, which order staff may not hold.
const TIMEOUT_MINS = Number(SETTING_DEFS.find((d) => d.key === 'confirmTimeoutMins')!.default);
const REFRESH_MS = 15_000;
const CHANNEL_TEXT: Record<OrderRow['channel'], string> = { online: 'Ordered in the app', walk_in: 'Walk-in order', phone: 'Phone order' };

const peso = (cents: number) => `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const kg = (grams: number) => `${(grams / 1000).toFixed(2)} kg`;

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    // The top bar's branch switcher belongs to the demo data; the API already limits staff to their own branch.
    <DashboardLayout title={title} hideBranch crumbs={[{ label: 'Order desk' }, { label: 'Orders', href: '/internal/orders' }, { label: title }]}>
      {children}
    </DashboardLayout>
  );
}

export default function OrderDetailPage() {
  const id = String(useParams<{ id: string }>()?.id ?? '');
  const now = useNow(1000);
  const permissions = useIdentity()?.access?.permissions ?? [];
  const canRead = permissions.includes('orders:read');
  const canEdit = permissions.includes('orders:update');
  // Refreshed so the page follows what customers, other staff and riders have done.
  const { data: o, error } = useOrder(canRead ? id : '', REFRESH_MS);
  const { data: riders } = useRiders();
  const transition = useTransitionOrder();

  const [assigning, setAssigning] = useState(false);
  const [reasonFor, setReasonFor] = useState<'failed' | 'cancel' | null>(null);
  const [bagOk, setBagOk] = useState(false);
  const [printMode, setPrintMode] = useState<PrintMode | null>(null);

  // Print once the slip is on the page, then take it off again.
  useEffect(() => {
    if (!printMode) return;
    const done = () => setPrintMode(null);
    window.addEventListener('afterprint', done, { once: true });
    const t = setTimeout(() => window.print(), 150);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printMode]);

  if (!canRead) return <Shell title="Order"><AccessDenied permission="orders:read" /></Shell>;
  if (!o) {
    // A bad id is refused (400) before the lookup, so it reads the same as a missing order.
    const missing = error instanceof ApiError && (error.status === 404 || error.status === 400);
    return (
      <Shell title="Order">
        {error ? (
          <Panel>
            <EmptyState title={missing ? 'Order not found' : 'Could not load this order'} sub={missing ? 'It does not exist, or belongs to another branch.' : refusalMessage(error)} />
            <div className="text-center"><Link href="/internal/orders" className="text-sm text-primary hover:underline">Back to orders</Link></div>
          </Panel>
        ) : <p className="text-sm text-gray-500 py-10 text-center">Loading order…</p>}
      </Shell>
    );
  }

  // ---------- display ----------
  const delivery = o.fulfillment === 'delivery';
  const rider = riders?.find((r) => r.id === o.riderId);
  const blocked = riderBlocked(riders, o);
  const customer = `${o.customer.firstName} ${o.customer.lastName}`;
  const firstName = o.customer.firstName;
  const address = o.deliveryAddress as { label?: string; line?: string; landmark?: string } | null;
  const owes = o.paymentStatus === 'unpaid' || o.paymentStatus === 'partially_paid';
  const statusText = o.status !== 'ready' ? STATUS_LABEL[o.status] : !delivery ? 'Ready for pickup' : o.riderId ? 'Rider assigned' : 'Ready · no rider';
  const iso = (at: Date | string) => new Date(at).toISOString();
  const placedAt = iso(o.placedAt);
  const placedText = isToday(placedAt) ? `today, ${fmtTime(placedAt)}` : fmtDateTime(placedAt);
  const failNote = [...o.orderEvents].reverse().find((e) => e.toStatus === 'failed_delivery')?.note;

  // ---------- actions ----------
  const actions = canEdit ? orderActions({ ...o, riderBlocked: blocked }) : [];
  const placed = o.status === 'placed';
  // A reminder for the packer before "Mark ready"; the tick is not saved.
  const needsBag = canEdit && o.status === 'confirmed' && o.coldChain;
  // Cancelling sits in the header, except on a new order where it is the "Reject" next to "Confirm".
  const headerActions = actions.filter((a) => a.key === 'cancel' && !placed);
  // A pickup is handed over in the PIN panel below, not with a button.
  const bannerActions = actions.filter((a) => !headerActions.includes(a) && a.key !== 'collected');

  const move = (to: OrderTransition, reason?: string) => {
    transition.mutate(
      { id: o.id, to, reason },
      {
        onSuccess: (r) => {
          toast.success(`${o.number}: ${STATUS_LABEL[r.order.status]}`);
          setReasonFor(null);
        },
        onError: (e) => toast.error(refusalMessage(e)),
      },
    );
  };
  const act = (key: OrderActionKey) =>
    runBoardAction(o, key, {
      transition: (_, to) => move(to),
      openAssign: () => setAssigning(true),
      openReason: (_, to) => setReasonFor(to),
      openCollect: () => {},
    });
  const buttons = (list: typeof actions) =>
    list.length > 0 && <StageActions actions={list} placed={placed} blocked={needsBag && !bagOk} pending={transition.isPending} onAct={act} />;

  // ---------- stage banner ----------
  const payChip = owes
    ? <DarkChip tone="copper"><Wallet className="w-3.5 h-3.5" {...ICON} />{PAY_SHORT[o.paymentMethod]} · collect {peso(o.amountDueCents)}</DarkChip>
    : <DarkChip tone="green"><CheckCircle2 className="w-3.5 h-3.5" {...ICON} />{PAY_STATE[o.paymentStatus].label} · {PAY_SHORT[o.paymentMethod]}</DarkChip>;
  const remainingSec = TIMEOUT_MINS * 60 - (now - new Date(o.placedAt).getTime()) / 1000;
  const stage = (title: string, chips: React.ReactNode, body?: React.ReactNode) => (
    <BannerLayout title={title} chips={chips} aside={bannerActions.length > 0 && <BannerActions>{buttons(bannerActions)}</BannerActions>}>{body}</BannerLayout>
  );
  const done = o.status === 'delivered' || o.status === 'collected';
  const banner = placed ? stage('Accept this order?', <>
    {remainingSec <= 0
      ? <DarkChip tone="red"><AlertTriangle className="w-3.5 h-3.5" {...ICON} />Overdue {clock(-remainingSec)}</DarkChip>
      : <DarkChip><Clock className="w-3.5 h-3.5" {...ICON} />Confirm within {clock(remainingSec)}</DarkChip>}
    {payChip}
  </>)
    : o.status === 'confirmed' ? stage('Prepare this order', payChip, o.coldChain && (
      <label className="mt-3 flex items-center gap-3 min-h-11 cursor-pointer text-sm font-semibold">
        <input type="checkbox" checked={bagOk} onChange={(e) => setBagOk(e.target.checked)} className="w-5 h-5 accent-[#d6202a] shrink-0" />
        Packed in insulated bag with ice packs
      </label>
    ))
    : o.status === 'ready' ? stage(!delivery ? `Hand over to ${firstName}` : o.riderId && !blocked ? 'Hand to rider' : 'Assign a rider', payChip)
    : o.status === 'out_for_delivery' ? stage('Out for delivery', payChip)
    : o.status === 'failed_delivery' ? stage('Delivery failed', payChip, <p className="mt-3 text-sm text-white/70">{failNote ?? 'Choose the next step.'}</p>)
    : o.status === 'cancelled' ? stage('Cancelled', o.cancelReason && <DarkChip tone="red"><XCircle className="w-3.5 h-3.5" {...ICON} />{o.cancelReason}</DarkChip>)
    : done ? (
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <span className="w-12 h-12 rounded-full bg-[#1f6b3f] text-white flex items-center justify-center shrink-0"><Check className="w-6 h-6" strokeWidth={2.5} /></span>
        <h2 className="flex-1 text-[26px] sm:text-[32px] leading-none uppercase text-[#1d4d33] break-words" style={OSWALD}>
          {STATUS_LABEL[o.status]}{o.completedAt ? ` · ${fmtTime(iso(o.completedAt))}` : ''}
        </h2>
        <Link href="/internal/orders" className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#1f6b3f] text-sm font-semibold text-white hover:bg-[#195a35]">
          Orders <ArrowRight className="w-4 h-4" {...ICON} />
        </Link>
      </div>
    ) : null;

  return (
    <Shell title={o.number}>
      <div className="print:hidden space-y-5 sm:space-y-6 text-[#1d1716]">
        {/* Header */}
        <div>
          <Link href="/internal/orders" className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-0 text-sm font-medium text-[#5b4f4b] hover:text-primary"><ArrowLeft className="w-4 h-4" {...ICON} />Orders</Link>
          <div className="mt-1 sm:mt-2 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <h1 className="text-4xl sm:text-5xl leading-none uppercase text-[#1d1716] break-words" style={OSWALD}>{o.number}</h1>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Tag className={STATUS_PILL[o.status].cls}><span className={cn('w-1.5 h-1.5 rounded-full', STATUS_PILL[o.status].dot)} />{statusText}</Tag>
                <Tag className="bg-[#f3ece6] text-[#3d3230]">
                  {delivery ? <Truck className="w-3.5 h-3.5" {...ICON} /> : <Store className="w-3.5 h-3.5" {...ICON} />}{delivery ? 'Delivery' : 'Pickup'}
                </Tag>
                {o.coldChain && (
                  <Tag className="bg-sky-50 text-sky-800">
                    <Snowflake className="w-3.5 h-3.5" {...ICON} />Cold chain{delivery && o.maxDeliveryMins ? ` · deliver within ${o.maxDeliveryMins} min of pickup` : ''}
                  </Tag>
                )}
              </div>
              <p className="mt-3 text-sm text-[#6b5f5a]">
                Placed {placedText} ({timeAgo(placedAt)}) · Slot <b className="font-semibold text-[#1d1716]">{o.slot}</b> · {CHANNEL_TEXT[o.channel]} · {o.branch.name}
              </p>
            </div>
            {(printModes(o.status).length > 0 || headerActions.length > 0) && (
              <div className="flex flex-wrap items-center gap-2">
                {printModes(o.status).map((mode) => (
                  <LightButton key={mode} className="sm:h-11 rounded-xl" onClick={() => setPrintMode(mode)}>
                    <Printer className="w-4 h-4" {...ICON} />{mode === 'pick' ? 'Print pick list' : 'Print packing slip'}
                  </LightButton>
                ))}
                {buttons(headerActions)}
              </div>
            )}
          </div>
        </div>

        {/* Stage action banner */}
        {canEdit && banner && <Banner tone={o.status === 'out_for_delivery' ? 'blue' : done ? 'green' : 'dark'}>{banner}</Banner>}

        {/* Fulfillment panels (picking and weighing, refund, pickup hand-over) slot in here. */}
        {canEdit && o.status === 'confirmed' && <PickingPanel key={o.id} order={o} />}
        {showCollectPanel(permissions, o) && <CollectPanel key={o.id} order={o} />}
        {showRefundPanel(permissions, o) && <RefundPanel key={o.id} order={o} />}

        <div className="grid grid-cols-1 gap-5 lg:gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr] items-start">
          {/* Items */}
          <Card className="lg:col-start-1 lg:row-start-1 overflow-hidden">
            <div className="flex flex-wrap items-baseline gap-x-3 px-4 sm:px-6 py-4 border-b border-[#eadfd6]">
              <CardTitle>Items</CardTitle>
              <span className="text-sm text-gray-500">{o.orderItems.length} item{o.orderItems.length === 1 ? '' : 's'}</span>
            </div>
            <ul className="divide-y divide-[#f0e7df]">
              {o.orderItems.map((it) => (
                <li key={it.id} className="px-4 sm:px-6 py-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="font-semibold text-[15px] leading-snug break-words">{it.productName}</p>
                      {it.pickStatus && it.pickStatus !== 'pending' && <Tag className={cn('px-2 py-0.5', isDropped(it.pickStatus) ? 'bg-red-50 text-primary' : 'bg-[#f3ece6] text-[#3d3230]')}>{PICK_LABEL[it.pickStatus]}</Tag>}
                      {it.cutName && <Tag className="px-2 py-0.5 bg-red-50 text-primary font-semibold whitespace-normal"><Scissors className="w-3.5 h-3.5" {...ICON} />{it.cutName}{it.cutFeeCents > 0 ? ` (+${peso(it.cutFeeCents)})` : ''}</Tag>}
                    </div>
                    <p className="mt-1 text-[13px] text-[#5b4f4b] flex flex-wrap gap-x-2.5 gap-y-0.5">
                      {it.soldByWeight ? (
                        <>
                          {/* estWeightG and actualWeightG are the weight of the whole line. */}
                          <span>{peso(it.unitPriceCents)}/kg · est. <b className="font-semibold text-[#1d1716]">{kg(it.estWeightG ?? 0)}</b>{it.quantity > 1 ? ` · ${it.quantity} packs` : ''}</span>
                          {it.actualWeightG ? <span className="text-green-700 font-medium">Weighed {kg(it.actualWeightG)}</span> : null}
                        </>
                      ) : <span>{peso(it.unitPriceCents)} × <b className="font-semibold text-[#1d1716]">{it.quantity}</b></span>}
                      <span className="text-gray-400">{it.sku}</span>
                    </p>
                    {it.note && <p className="text-xs mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 text-amber-800 px-2.5 py-1"><StickyNote className="w-3.5 h-3.5 shrink-0" {...ICON} />{it.note}</p>}
                  </div>
                  <p className={cn('font-bold text-[15px] shrink-0 tabular-nums', isDropped(it.pickStatus) && 'line-through text-gray-400')}>{peso(it.finalPriceCents)}</p>
                </li>
              ))}
            </ul>
          </Card>

          {/* Side cards */}
          <div className="space-y-5 lg:space-y-6 min-w-0 lg:col-start-2 lg:row-start-1 lg:row-span-2">
            {delivery && <RiderStrip order={o} rider={rider} blocked={blocked} />}

            <Card className="p-5 sm:p-6">
              <CardTitle>{delivery ? 'Deliver to' : 'Customer'}</CardTitle>
              <div className="mt-4 flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-red-50 border border-red-100 text-primary flex items-center justify-center text-lg shrink-0" style={OSWALD}>{initials(customer)}</div>
                <p className="font-semibold text-[17px] truncate">{customer}</p>
              </div>
              {o.customer.mobile && (
                <a href={`tel:${o.customer.mobile.replace(/\s+/g, '')}`} className="mt-4 w-full inline-flex items-center justify-center gap-2 h-12 px-3 rounded-xl bg-brand-ink text-white text-sm font-semibold hover:bg-[#1d1716]">
                  <Phone className="w-4 h-4 shrink-0" {...ICON} />{o.customer.mobile}
                </a>
              )}
              <div className="mt-4 rounded-xl bg-[#f3ece6] p-4 text-sm flex gap-3">
                {delivery ? <MapPin className="w-5 h-5 text-[#d6202a] shrink-0" {...ICON} /> : <Store className="w-5 h-5 text-primary shrink-0" {...ICON} />}
                <div className="min-w-0">
                  {!delivery ? <p className="font-semibold">Pickup at {o.branch.name}</p> : address?.line ? (
                    <>
                      <p className="font-semibold break-words">{address.label ? `${address.label} · ` : ''}{address.line}</p>
                      {address.landmark && <p className="text-[13px] text-[#5b4f4b] mt-1 break-words">Landmark: {address.landmark}</p>}
                    </>
                  ) : <p className="text-[13px] text-[#5b4f4b]">No delivery address on file.</p>}
                </div>
              </div>
            </Card>

            <Card className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <CardTitle>Payment</CardTitle>
                <span className={cn('rounded-lg border px-2.5 py-1 text-xs font-semibold whitespace-nowrap', PAY_STATE[o.paymentStatus].cls)}>{PAY_STATE[o.paymentStatus].label}</span>
              </div>
              <p className="mt-3 flex items-center gap-2 text-sm font-semibold"><Wallet className="w-4 h-4 text-[#5b4f4b] shrink-0" {...ICON} />{done ? PAY_SHORT[o.paymentMethod] : PAY_LINE[o.paymentMethod]}</p>
              <dl className="mt-4 pt-4 border-t border-[#eadfd6] space-y-2 text-sm">
                <PayRow k="Items" v={peso(o.subtotalCents)} />
                {o.cutFeesCents > 0 && <PayRow k="Cut fees" v={peso(o.cutFeesCents)} />}
                {delivery && <PayRow k="Delivery fee" v={o.deliveryFeeCents > 0 ? peso(o.deliveryFeeCents) : 'Free'} />}
                {o.storeDiscountCents > 0 && <PayRow k="Discount" v={`−${peso(o.storeDiscountCents)}`} cls="text-green-700" />}
                {o.specialDiscountCents > 0 && <PayRow k="Special discount" v={`−${peso(o.specialDiscountCents)}`} cls="text-green-700" />}
              </dl>
              <div className="mt-4 flex items-end justify-between gap-3">
                <span className="font-semibold pb-0.5">Total</span>
                <span className="text-3xl sm:text-[34px] leading-none text-primary whitespace-nowrap" style={OSWALD}>{peso(o.totalCents)}</span>
              </div>
              {o.refundedCents > 0 && <dl className="mt-2 text-sm"><PayRow k="Refunded" v={`−${peso(o.refundedCents)}`} cls="text-orange-700" /></dl>}
              {owes && !done && o.status !== 'cancelled' && (
                <p className="mt-4 rounded-xl bg-amber-50 border border-amber-100 px-3.5 py-3 text-[13px] text-amber-900">
                  {o.paymentMethod === 'cod' ? 'The rider collects ' : 'To collect: '}<b>{peso(o.amountDueCents)}</b>
                </p>
              )}
              {/* A delivered COD order is marked paid only when its cash is remitted, so it must not read as money still to collect. */}
              {owes && o.status === 'delivered' && o.paymentMethod === 'cod' && (
                <p className="mt-4 rounded-xl bg-background border border-[#eadfd6] px-3.5 py-3 text-[13px] text-[#5b4f4b]">Cash collected by rider — awaiting remittance</p>
              )}
            </Card>
          </div>

          {/* Timeline */}
          <Card className="p-5 sm:p-6 lg:col-start-1 lg:row-start-2">
            <CardTitle className="mb-4">Timeline</CardTitle>
            <Timeline rows={orderTimeline(o)} />
          </Card>
        </div>
      </div>

      {printMode && <PrintView order={o} mode={printMode} />}
      {assigning && <AssignRiderDialog order={o} onClose={() => setAssigning(false)} />}
      {reasonFor && (
        <ReasonDialog key={reasonFor} to={reasonFor} number={o.number} pending={transition.isPending}
          onClose={() => setReasonFor(null)} onSubmit={(reason) => move(reasonFor, reason)} />
      )}
    </Shell>
  );
}
