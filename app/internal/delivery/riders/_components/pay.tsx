'use client';

// Riders page → "Payout statements" tab (master–detail). Weekly statements run Monday–Sunday (Manila) and are
// paid the following Monday. Figures are the rider's delivered orders priced with the shared pay rule.
import { useRef, useState } from 'react';
import { Download, Info } from 'lucide-react';
import { toast } from 'sonner';
import { PAY_RULES } from '@/components/delivery/helpers';
import { useCodOverview, usePayoutStatement } from '@/hooks/use-cod';
import { errorMessage } from '@/lib/api-client';
import { exportCsv, pesoShort } from '@/lib/logic';
import { addDays } from '@/lib/manila-date';
import { cn } from '@/lib/utils';
import type { PayoutWeek } from '@/schema/cod';
import type { PayoutRow, PayoutStatement } from '@/types/cod';
import type { RiderRow } from '@/types/rider';
import { Avatar, ICON, OSWALD, STATUS, plural } from '@/app/internal/delivery/riders/_components/own';
import { pesos, scrollToDetail, selRowCls, smallCaps } from '@/app/internal/delivery/riders/_components/cod';

type Row = PayoutRow & { r: RiderRow };
const BASE = pesoShort(PAY_RULES.baseCents / 100);
const PER_KM = pesoShort(PAY_RULES.perKmCents / 100);

const day = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
const md = (d: string) => day(d, { month: 'short', day: 'numeric' });

export function PayTab({ riders, canSeeCash, onCod }: { riders: RiderRow[]; canSeeCash: boolean; onCod: (riderId: string) => void }) {
  const [week, setWeek] = useState<PayoutWeek>('last');
  const [selId, setSelId] = useState<string | null>(null);
  const [showZero, setShowZero] = useState(false);
  const detailRef = useRef<HTMLDivElement>(null);
  const statement = usePayoutStatement(week);
  const held = new Map((useCodOverview(canSeeCash).data?.holders ?? []).map((h) => [h.riderId, h.heldCents]));

  if (!statement.data) {
    return <p className="py-10 text-center text-sm text-gray-500">{statement.isError ? errorMessage(statement.error) : 'Loading…'}</p>;
  }
  const { from, to, riders: paid } = statement.data;
  const label = `${md(from)}–${md(to)}`;
  const byRider = new Map(paid.map((p) => [p.riderId, p]));
  const rows: Row[] = riders
    .map((r) => ({ r, ...(byRider.get(r.id) ?? { riderId: r.id, trips: 0, km: 0, baseCents: 0, payCents: 0, days: Array<number>(7).fill(0) }) }))
    .sort((a, b) => b.payCents - a.payCents || a.r.name.localeCompare(b.r.name));
  const withTrips = rows.filter((x) => x.trips > 0);
  const zero = rows.length - withTrips.length;
  const visible = showZero ? rows : withTrips;
  const sel = visible.find((x) => x.riderId === selId) ?? visible[0];
  const totalTrips = rows.reduce((t, x) => t + x.trips, 0);
  const totalCents = rows.reduce((t, x) => t + x.payCents, 0);

  const pick = (id: string) => { setSelId(id); scrollToDetail(detailRef.current); };
  const exportStatement = () => {
    exportCsv(`rider-payouts-week-${from}.csv`, [
      ['Rider', 'Plate', 'Week', 'Trips', 'Distance (km)', `Base (${BASE}/trip)`, `Distance pay (${PER_KM}/km)`, 'Total payout'],
      ...withTrips.map((x) => [x.r.name, x.r.plateNo, label, x.trips, x.km, x.baseCents / 100, (x.payCents - x.baseCents) / 100, x.payCents / 100]),
      ['Total', '', label, totalTrips, Math.round(rows.reduce((t, x) => t + x.km, 0) * 10) / 10,
        rows.reduce((t, x) => t + x.baseCents, 0) / 100, rows.reduce((t, x) => t + x.payCents - x.baseCents, 0) / 100, totalCents / 100],
    ]);
    toast.success('Payout statement exported', { description: `${week === 'last' ? 'Last' : 'This'} week · ${label}` });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,9fr)_minmax(0,11fr)] gap-4 lg:gap-6 items-start">
      {/* LEFT: statement list */}
      <section className="rounded-2xl border border-[#eadfd6] bg-[#fffdfb] min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 sm:px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#1d1716]">{week === 'last' ? 'Last week' : 'This week'} · {label}</h2>
            <p className="mt-0.5 text-xs font-medium text-primary">
              Pay day {day(addDays(to, 1), { weekday: 'short', month: 'short', day: 'numeric' })}{week === 'this' ? ' · running total' : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div role="group" aria-label="Statement week" className="inline-flex gap-1 rounded-lg bg-[#ebe4dd] p-1">
              {([['this', 'This week'], ['last', 'Last week']] as const).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={week === k} onClick={() => setWeek(k)}
                  className={cn('h-8 px-3 rounded-md text-sm whitespace-nowrap transition-colors', week === k ? 'bg-white font-semibold text-[#1d1716] shadow-sm' : 'font-medium text-[#5b4f4b] hover:text-[#1d1716]')}>{l}</button>
              ))}
            </div>
            <button type="button" onClick={exportStatement} aria-label="Export statement CSV" title="Export statement CSV"
              className="w-10 h-10 rounded-lg border border-[#e3d6cc] bg-white flex items-center justify-center text-[#1d1716] hover:bg-background">
              <Download className="w-4 h-4" {...ICON} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_3.5rem_6.5rem] gap-2 px-4 sm:px-5 py-2 border-t border-[#f0e8e2] text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-500">
          <span>Rider</span><span className="text-right">Trips</span><span className="text-right">Payout</span>
        </div>
        <ul className="divide-y divide-[#f0e8e2] border-t border-[#f0e8e2]">
          {visible.map((x) => (
            <li key={x.riderId}>
              <button type="button" onClick={() => pick(x.riderId)} aria-current={sel?.riderId === x.riderId ? 'true' : undefined}
                className={cn(selRowCls(sel?.riderId === x.riderId), 'grid grid-cols-[minmax(0,1fr)_3.5rem_6.5rem] gap-2 items-center px-4 sm:px-5 py-2.5 text-sm')}>
                <span className={cn('truncate font-medium', x.trips ? 'text-[#1d1716]' : 'text-gray-400')}>{x.r.name}</span>
                <span className="text-right tabular-nums text-[#3d3230]">{x.trips}</span>
                <span className="text-right tabular-nums font-semibold text-[#1d1716]">{pesos(x.payCents)}</span>
              </button>
            </li>
          ))}
        </ul>
        {zero > 0 && (
          <div className="border-t border-[#f0e8e2] py-2 text-center">
            <button type="button" onClick={() => setShowZero((v) => !v)} className="h-9 px-3 text-sm font-medium text-primary hover:underline underline-offset-2">
              {showZero ? 'Hide riders with no trips' : `Show ${plural(zero, 'rider')} with no trips`}
            </button>
          </div>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)_3.5rem_6.5rem] gap-2 px-4 sm:px-5 py-3 border-t border-[#eadfd6] bg-background text-sm font-semibold text-[#1d1716]">
          <span>Total · {plural(withTrips.length, 'rider')}</span>
          <span className="text-right tabular-nums">{totalTrips}</span>
          <span className="text-right tabular-nums">{pesos(totalCents)}</span>
        </div>
      </section>

      {/* RIGHT: selected rider's statement */}
      <div ref={detailRef} className="min-w-0 scroll-mt-20">
        {sel ? <PayDetail x={sel} from={from} heldCents={held.get(sel.riderId) ?? 0} onCod={onCod} /> : (
          <section className="rounded-2xl border border-[#eadfd6] bg-[#fffdfb] px-5 py-12 text-center text-sm text-gray-500">No trips in this week yet.</section>
        )}
      </div>
    </div>
  );
}

function PayDetail({ x, from, heldCents, onCod }: { x: Row; from: PayoutStatement['from']; heldCents: number; onCod: (id: string) => void }) {
  const { r } = x;
  const lines = [
    { label: 'Base', sub: `${plural(x.trips, 'trip')} × ${BASE}`, cents: x.baseCents },
    { label: 'Distance', sub: `${x.km} km × ${PER_KM}, rounded per trip`, cents: x.payCents - x.baseCents },
  ];
  const days = x.days.map((trips, i) => ({ label: day(addDays(from, i), { weekday: 'short' }), trips }));
  const maxTrips = Math.max(1, ...x.days);

  return (
    <section className="rounded-2xl border border-[#eadfd6] bg-[#fffdfb] min-w-0">
      <div className="flex items-center gap-3 px-4 sm:px-5 pt-4 sm:pt-5 pb-4">
        <Avatar name={r.name} dim={r.status !== 'online'} dot={STATUS[r.status].dot} />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-[#1d1716] truncate">{r.name}</p>
          <p className="text-xs text-gray-500 truncate">{r.plateNo} · {plural(x.trips, 'trip')} · {x.km} km</p>
        </div>
      </div>

      <ul className="mx-4 sm:mx-5 divide-y divide-[#f0e8e2] border-y border-[#f0e8e2]">
        {lines.map((l) => (
          <li key={l.label} className="flex items-center gap-3 py-2.5">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[#1d1716]">{l.label}</p>
              <p className="text-xs text-gray-500">{l.sub}</p>
            </div>
            <span className="text-sm font-semibold tabular-nums text-[#1d1716]">{pesos(l.cents)}</span>
          </li>
        ))}
      </ul>
      <div className="mx-4 sm:mx-5 flex items-end justify-between gap-3 py-3">
        <span className="text-sm font-semibold text-[#1d1716]">Total payout</span>
        <span className="text-3xl leading-none font-semibold tabular-nums text-[#1d1716]" style={OSWALD}>{pesos(x.payCents)}</span>
      </div>
      {heldCents > 0 && (
        <div className="mx-4 sm:mx-5 mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-[#fdf4ea] border border-[#f1dcc4] px-3 py-2.5 text-sm text-[#8a5a37]">
          <Info className="w-4 h-4 shrink-0 text-primary" {...ICON} />
          <span className="flex-1 min-w-0">Still holding {pesos(heldCents)} COD</span>
          <button type="button" onClick={() => onCod(r.id)} className="font-semibold text-primary hover:underline underline-offset-2">Go to COD remittance</button>
        </div>
      )}

      <div className="px-4 sm:px-5 pt-4 pb-5">
        <p className={smallCaps}>By day</p>
        <div className="mt-3 grid grid-cols-7 gap-2 items-end h-36" role="img" aria-label={`Trips per day: ${days.map((d) => `${d.label} ${d.trips}`).join(', ')}`}>
          {days.map((d) => (
            <div key={d.label} className="flex flex-col items-center justify-end h-full min-w-0">
              <span className="text-xs tabular-nums mb-1 text-[#3d3230] font-semibold">{d.trips}</span>
              <div className="w-full max-w-9 rounded-t-md bg-brand-ink" style={{ height: `${(d.trips / maxTrips) * 96}px`, minHeight: d.trips ? 4 : 0 }} />
              <div className="w-full max-w-9 h-px bg-[#e3d6cc]" />
              <span className="mt-1.5 text-xs text-gray-500">{d.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
