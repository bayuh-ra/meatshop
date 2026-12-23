'use client';

// Riders page → "COD remittance" tab (master–detail): riders holding cash on the left, the selected rider's
// unsettled COD orders and the "Record remittance" form on the right. Handed-over-today list under the riders.
// Cash is only on record for orders delivered through the rider app; staff-marked deliveries are listed
// under "Cash not recorded".
import { useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Phone } from 'lucide-react';
import { toast } from 'sonner';
import { useCodOverview, useCreateCodRemittance, useRiderCod } from '@/hooks/use-cod';
import { errorMessage, refusalMessage } from '@/lib/api-client';
import { peso } from '@/lib/logic';
import { manilaDateTime } from '@/lib/manila-date';
import { cn } from '@/lib/utils';
import type { CodHolder, CodUnrecorded } from '@/types/cod';
import type { RiderRow } from '@/types/rider';
import { Avatar, ICON, OSWALD, STATUS, plural } from '@/app/internal/delivery/riders/_components/own';

/** Shared master–detail bits (also used by Payout statements). */
export const selRowCls = (on: boolean) => cn('w-full text-left border-l-[3px] transition-colors', on ? 'bg-[#fdf1f0] border-l-primary' : 'border-l-transparent hover:bg-background');
export const smallCaps = 'text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500';
/** On phones the detail panel sits under the list: bring it into view after a tap. */
export function scrollToDetail(el: HTMLElement | null) {
  if (el && typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
export const pesos = (cents: number) => peso(cents / 100);

type Holder = CodHolder & { r: RiderRow };
type Method = 'Cash' | 'GCash';

export function CodTab({ riders, canEdit, selectedId, onSelect }: {
  riders: RiderRow[]; canEdit: boolean; selectedId: string | null; onSelect: (id: string | null) => void;
}) {
  const overview = useCodOverview();
  const [showSettled, setShowSettled] = useState(false);
  const detailRef = useRef<HTMLDivElement>(null);

  if (!overview.data) {
    return <p className="py-10 text-center text-sm text-gray-500">{overview.isError ? errorMessage(overview.error) : 'Loading…'}</p>;
  }

  const byId = new Map(riders.map((r) => [r.id, r]));
  const holders: Holder[] = overview.data.holders
    .flatMap((h) => { const r = byId.get(h.riderId); return r ? [{ ...h, r }] : []; })
    .sort((a, b) => Number(b.r.status === 'offline') - Number(a.r.status === 'offline') || b.heldCents - a.heldCents);
  const holding = new Set(holders.map((h) => h.riderId));
  const settled = riders.filter((r) => !holding.has(r.id));
  const total = holders.reduce((t, h) => t + h.heldCents, 0);
  const handed = overview.data.remittedToday;
  const unrecorded = overview.data.unrecorded;
  const handedTotal = handed.reduce((t, x) => t + x.amountCents, 0);
  const sel = holders.find((h) => h.riderId === selectedId) ?? holders[0];

  const pick = (id: string) => { onSelect(id); scrollToDetail(detailRef.current); };
  /** After recording everything a rider holds: move on to the next one. */
  const done = (id: string, all: boolean) => {
    const i = holders.findIndex((h) => h.riderId === id);
    onSelect(all ? (holders[i + 1] ?? holders.find((h) => h.riderId !== id))?.riderId ?? null : id);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,9fr)_minmax(0,11fr)] gap-4 lg:gap-6 items-start">
      {/* LEFT: riders holding cash */}
      <section className="rounded-2xl border border-[#eadfd6] bg-[#fffdfb] min-w-0 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-4">
          <h2 className="text-base font-semibold text-[#1d1716]">Cash to collect</h2>
          <span className="text-lg font-semibold tabular-nums text-primary">{pesos(total)}</span>
        </div>

        {holders.length === 0 ? (
          <p className="px-5 py-6 text-center text-sm text-gray-500 border-t border-[#f0e8e2]">No rider is holding COD cash right now.</p>
        ) : (
          <ul className="divide-y divide-[#f0e8e2] border-t border-[#f0e8e2]">
            {holders.map((h) => {
              const off = h.r.status === 'offline';
              const sub = `${plural(h.orderCount, 'COD order')} · holding since ${manilaDateTime(h.since)}`;
              const on = sel?.riderId === h.riderId;
              return (
                <li key={h.riderId}>
                  <button type="button" onClick={() => pick(h.riderId)} aria-current={on ? 'true' : undefined}
                    className={cn(selRowCls(on), 'flex items-center gap-3 px-4 sm:px-5 py-3')}>
                    <Avatar name={h.r.name} size="sm" dim={off} dot={STATUS[h.r.status].dot} />
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold text-[#1d1716] truncate">{h.r.name}</span>
                      <span className={cn('block text-xs truncate', off ? 'text-primary font-medium' : 'text-gray-500')}>{off ? `Offline · ${sub}` : sub}</span>
                    </span>
                    <span className="font-bold tabular-nums text-[#1d1716] shrink-0">{pesos(h.heldCents)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <button type="button" onClick={() => setShowSettled((x) => !x)} aria-expanded={showSettled}
          className="w-full flex items-center gap-2 px-4 sm:px-5 py-3 border-t border-[#f0e8e2] text-left text-sm font-medium text-[#1f6b3f] hover:bg-background">
          <CheckCircle2 className="w-4 h-4 shrink-0" {...ICON} />
          <span className="flex-1">{plural(settled.length, 'rider')} with no cash to hand over</span>
          {showSettled ? <ChevronUp className="w-4 h-4 text-gray-400" {...ICON} /> : <ChevronDown className="w-4 h-4 text-gray-400" {...ICON} />}
        </button>
        {showSettled && settled.length > 0 && (
          <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 bg-background border-t border-[#f0e8e2]">
            {settled.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-3 py-2.5 border-b border-r border-[#efe6de] min-w-0">
                <Avatar name={r.name} size="sm" dim={r.status !== 'online'} dot={STATUS[r.status].dot} />
                <p className="text-[13px] font-semibold text-[#1d1716] truncate">{r.name}</p>
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-[#f0e8e2]">
          <p className={cn(smallCaps, 'px-4 sm:px-5 pt-4 pb-2')}>Handed over today · {pesos(handedTotal)}</p>
          {handed.length === 0 ? (
            <p className="px-4 sm:px-5 pb-4 text-sm text-gray-500">Nothing handed over yet today.</p>
          ) : (
            <ul className="divide-y divide-[#f0e8e2]">
              {handed.map((x) => (
                <li key={x.id} className="flex items-center gap-3 px-4 sm:px-5 py-2.5">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-[#1d1716] truncate">{x.riderName}</p>
                    <p className="text-xs text-gray-500">{[x.note, plural(x.orderCount, 'order'), manilaDateTime(x.receivedAt)].filter(Boolean).join(' · ')}</p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-[#1f6b3f] whitespace-nowrap">{pesos(x.amountCents)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* RIGHT: selected rider */}
      <div ref={detailRef} className="min-w-0 scroll-mt-20">
        {sel ? (
          <CodDetail key={sel.riderId} holder={sel} canEdit={canEdit} onDone={done} />
        ) : (
          <section className="rounded-2xl border border-[#eadfd6] bg-[#fffdfb] px-5 py-12 text-center">
            <CheckCircle2 className="w-8 h-8 mx-auto text-[#1f6b3f]" {...ICON} />
            <p className="mt-3 text-lg font-semibold text-[#1d1716]">{unrecorded.length ? 'No recorded cash to collect' : 'All cash collected'}</p>
            <p className="mt-1 text-sm text-gray-500">{unrecorded.length ? 'Check the deliveries under “Cash not recorded”.' : 'No rider is holding COD cash.'}</p>
          </section>
        )}
      </div>
      {unrecorded.length > 0 && <CashNotRecorded orders={unrecorded} />}
    </div>
  );
}

/** Read-only: there is no recorded amount to receive against these. */
function CashNotRecorded({ orders }: { orders: CodUnrecorded[] }) {
  return (
    <section className="lg:col-span-2 rounded-2xl border border-[#f1dcc4] bg-[#fdf4ea] min-w-0">
      <div className="px-4 sm:px-5 py-4">
        <h2 className="text-base font-semibold text-[#1d1716]">Cash not recorded · {plural(orders.length, 'order')}</h2>
        <p className="mt-1 text-sm text-[#8a5a37]">
          Staff marked these COD orders delivered, so no cash was recorded and they cannot be remitted here. Confirm the cash was received.
        </p>
      </div>
      <ul className="divide-y divide-[#f1dcc4] border-t border-[#f1dcc4] max-h-72 overflow-y-auto">
        {orders.map((o) => (
          <li key={o.orderId} className="flex items-center gap-3 px-4 sm:px-5 py-2.5 text-sm">
            <span className="flex-1 min-w-0">
              <span className="block font-bold text-[#1d1716]">{o.number}</span>
              <span className="block text-xs text-gray-500 truncate">
                {[o.riderName ?? 'No rider', o.deliveredAt && `delivered ${manilaDateTime(o.deliveredAt)}`].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="tabular-nums text-[#1d1716] shrink-0">{pesos(o.amountDueCents)} due</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CodDetail({ holder, canEdit, onDone }: { holder: Holder; canEdit: boolean; onDone: (riderId: string, all: boolean) => void }) {
  const { r } = holder;
  const orders = useRiderCod(r.id);
  const create = useCreateCodRemittance();
  // Orders start ticked; a new delivery that shows up while the form is open is ticked too.
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [method, setMethod] = useState<Method>('Cash');
  const off = r.status === 'offline';
  const chosen = (orders.data ?? []).filter((o) => !left.has(o.orderId));
  const amountCents = chosen.reduce((t, o) => t + o.cashCents, 0);
  const rest = holder.heldCents - amountCents;
  const tel = r.phone?.replace(/[^+\d]/g, '');

  const toggle = (id: string) => setLeft((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const submit = () => create.mutate(
    { riderId: r.id, orderIds: chosen.map((o) => o.orderId), amountCents, note: method },
    {
      onSuccess: () => {
        toast.success(`${pesos(amountCents)} remittance recorded`, { description: r.name });
        setLeft(new Set());
        onDone(r.id, chosen.length === orders.data?.length);
      },
      onError: (err) => toast.error(refusalMessage(err)),
    },
  );

  const stats = [
    { label: 'Expected', value: pesos(holder.heldCents) },
    { label: 'COD orders', value: String(holder.orderCount) },
    { label: 'Holding since', value: manilaDateTime(holder.since) },
  ];

  return (
    <section className="rounded-2xl border border-[#eadfd6] bg-[#fffdfb] min-w-0">
      <div className="flex items-center gap-3 px-4 sm:px-5 pt-4 sm:pt-5 pb-4">
        <Avatar name={r.name} dim={off} dot={STATUS[r.status].dot} />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-[#1d1716] truncate">{r.name}</p>
          <p className={cn('text-xs truncate', off ? 'text-primary font-medium' : 'text-gray-500')}>{[STATUS[r.status].label, r.phone].filter(Boolean).join(' · ')}</p>
        </div>
        {tel && (
          <a href={`tel:${tel}`} aria-label={`Call ${r.name}`}
            className="w-11 h-11 rounded-full border border-[#eadfd6] bg-white flex items-center justify-center text-[#1d1716] hover:bg-background shrink-0">
            <Phone className="w-4 h-4" {...ICON} />
          </a>
        )}
      </div>

      <div className="mx-4 sm:mx-5 grid grid-cols-3 divide-x divide-[#f0e8e2] rounded-xl border border-[#eadfd6] bg-white">
        {stats.map((x) => (
          <div key={x.label} className="px-3 py-2.5 min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-500 truncate">{x.label}</p>
            <p className="mt-0.5 text-base sm:text-lg leading-tight tabular-nums text-[#1d1716]" style={OSWALD}>{x.value}</p>
          </div>
        ))}
      </div>

      <div className="px-4 sm:px-5 pt-5">
        <p className={smallCaps}>COD orders</p>
        {!orders.data ? (
          <p className="mt-2 text-sm text-gray-500">{orders.isError ? errorMessage(orders.error) : 'Loading…'}</p>
        ) : (
          <ul className="mt-1 divide-y divide-[#f0e8e2]">
            {orders.data.map((o) => (
              <li key={o.orderId}>
                <label className="flex items-center gap-3 py-2.5 text-sm cursor-pointer">
                  <input type="checkbox" checked={!left.has(o.orderId)} onChange={() => toggle(o.orderId)} disabled={!canEdit} className="w-4 h-4 accent-[#d6202a]" />
                  <span className="flex-1 min-w-0">
                    <span className="block font-bold text-[#1d1716]">{o.number}</span>
                    <span className="block text-xs text-gray-500 truncate">delivered {manilaDateTime(o.deliveredAt)}</span>
                  </span>
                  <span className="tabular-nums text-[#1d1716] shrink-0">{pesos(o.cashCents)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form className="px-4 sm:px-5 pt-5 pb-5 mt-1 border-t border-[#f0e8e2]"
        onSubmit={(e) => { e.preventDefault(); if (canEdit && chosen.length) submit(); }}>
        <p className={smallCaps}>Record remittance</p>
        <div role="group" aria-label="Handed over by" className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-[#ebe4dd] p-1 sm:w-48">
          {(['Cash', 'GCash'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={method === k} onClick={() => setMethod(k)}
              className={cn('h-9 rounded-md text-sm transition-colors', method === k ? 'bg-white font-semibold text-[#1d1716] shadow-sm' : 'font-medium text-[#5b4f4b] hover:text-[#1d1716]')}>{k}</button>
          ))}
        </div>
        <p className={cn('mt-2 text-sm', rest === 0 ? 'text-[#1f6b3f]' : 'text-primary')}>
          {rest === 0 ? 'Covers everything the rider holds' : `${pesos(rest)} stays with the rider`}
        </p>
        <button type="submit" disabled={!canEdit || !chosen.length || create.isPending}
          className="mt-3 w-full h-11 rounded-lg bg-[#d6202a] text-sm font-semibold text-white hover:bg-primary disabled:bg-[#efa4a8]">
          Confirm {chosen.length ? pesos(amountCents) : ''} received
        </button>
        {!canEdit && <p className="mt-2 text-xs text-gray-500">You need the riders:update permission to record remittances.</p>}
      </form>
    </section>
  );
}
