'use client';

import { useState } from 'react';
import { useNow } from '@/components/delivery/helpers';
import { useRiderEarnings } from '@/hooks/use-rider-app';
import { fmtTime, peso, pesoShort } from '@/lib/logic';
import type { RiderTrip } from '@/types/rider-app';
import { kmLabel } from './flow';
import { HEADING, PageTitle, card } from './ui';
import { cn } from '@/lib/utils';

const dayLabel = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const total = (trips: RiderTrip[]) => trips.reduce((t, x) => t + x.payCents, 0);
const plural = (n: number) => `${n} trip${n === 1 ? '' : 's'}`;

export function RiderEarnings() {
  const { data, isError } = useRiderEarnings();
  const now = useNow(60_000);
  const [pick, setPick] = useState(6); // 0..6 = the last 7 days, 6 = today

  if (!data) {
    return (
      <div className="space-y-5">
        <PageTitle>Earnings</PageTitle>
        <p className="text-sm text-stone-600">{isError ? 'Could not load your earnings. Please try again.' : 'Loading…'}</p>
      </div>
    );
  }

  // The last 7 days, all from delivered orders (same pay rule as every trip row).
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (6 - i));
    const trips = data.trips.filter((t) => new Date(t.deliveredAt).toDateString() === d.toDateString());
    return { date: d, trips, cents: total(trips) };
  });
  const today = days[6];
  const sel = days[pick];
  const week = days.reduce((t, d) => t + d.cents, 0);
  const maxAmt = Math.max(...days.map((d) => d.cents), 1);
  const first = days[0].date;
  const sameMonth = first.getMonth() === today.date.getMonth();
  const weekRange = `${first.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}–${today.date.toLocaleDateString('en-US', sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`;
  const remittedToday = data.remittedToday.filter((x) => new Date(x.receivedAt).toDateString() === today.date.toDateString()).reduce((t, x) => t + x.cents, 0);

  return (
    <div className="space-y-5">
      <PageTitle>Earnings</PageTitle>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4">
          {/* Today */}
          <section aria-label="Today’s earnings" className="rounded-xl bg-brand-ink p-5 text-white sm:p-6">
            <p className="text-sm text-stone-300 sm:text-[15px]">Today · {dayLabel(today.date)}</p>
            <p className="mt-1 text-5xl font-bold leading-none sm:text-6xl" style={HEADING}>{peso(today.cents / 100)}</p>
            <p className="mt-2 text-sm text-stone-300 sm:text-[15px]">{plural(today.trips.length)}</p>
          </section>

          {/* This week */}
          <section aria-label="This week" className={cn(card, 'p-4 sm:p-5')}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-base font-semibold text-brand-ink sm:text-[17px]">This week · {weekRange}</p>
                <p className="text-sm text-stone-600">Tap a day to see its trips</p>
              </div>
              <p className="text-3xl font-bold leading-none text-brand-ink sm:text-4xl" style={HEADING}>{pesoShort(week / 100)}</p>
            </div>
            <div className="mt-4 grid h-48 grid-cols-7 items-end gap-1.5 sm:gap-2">
              {days.map((d, i) => {
                const isTodayBar = i === 6;
                const on = i === pick;
                return (
                  <button key={i} type="button" onClick={() => setPick(i)} aria-pressed={on}
                    aria-label={`${d.date.toLocaleDateString('en-US', { weekday: 'long' })}: ${pesoShort(d.cents / 100)}, ${d.trips.length} trips`}
                    className="group flex h-full min-w-0 flex-col items-center justify-end gap-1 rounded-md focus-visible:outline-2 focus-visible:outline-primary">
                    <span className={cn('text-[10px] font-semibold sm:text-xs', on ? 'text-brand-ink' : 'text-stone-500')}>{pesoShort(d.cents / 100)}</span>
                    <span className={cn('w-full rounded-t-md transition-colors',
                      isTodayBar ? 'bg-primary' : on ? 'bg-[#c9a98c]' : 'bg-[#e5d6c8] group-hover:bg-[#d8c3b0]')}
                      style={{ height: `${Math.max(4, (d.cents / maxAmt) * 128)}px` }} />
                    <span className={cn('text-xs sm:text-sm', on ? 'font-semibold text-brand-ink' : 'text-stone-600')}>{d.date.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* COD cash */}
          <section aria-label="COD cash" className={cn(card, 'overflow-hidden')}>
            <div className="grid grid-cols-2 divide-x divide-[#eadfd6]">
              <div className="p-4 sm:px-5">
                <p className="text-sm text-stone-600">COD cash held</p>
                <p className={cn('mt-0.5 text-3xl font-bold leading-tight sm:text-4xl', data.codHeldCents > 0 ? 'text-primary' : 'text-brand-ink')} style={HEADING}>{pesoShort(data.codHeldCents / 100)}</p>
              </div>
              <div className="p-4 sm:px-5">
                <p className="text-sm text-stone-600">Remitted today</p>
                <p className="mt-0.5 text-3xl font-bold leading-tight text-brand-ink sm:text-4xl" style={HEADING}>{pesoShort(remittedToday / 100)}</p>
              </div>
            </div>
            {data.held.length > 0 && (
              <ul className="divide-y divide-[#eadfd6] border-t border-[#eadfd6]">
                {data.held.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5 sm:text-[15px]">
                    <span className="min-w-0 truncate"><span className="text-brand-ink">{o.number}</span><span className="text-stone-500"> · {fmtTime(o.deliveredAt)}</span></span>
                    <span className="shrink-0 font-semibold">{pesoShort(o.cents / 100)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="border-t border-[#eadfd6] bg-[#f8f3ee] px-4 py-3 text-sm text-stone-600 sm:px-5">
              {data.codHeldCents > 0 ? 'Hand this cash to the branch cashier before you end your shift.' : 'No cash on hand — nothing to remit.'}
            </p>
          </section>
        </div>

        {/* Trips of the selected day */}
        <section aria-label="Trips" className={cn(card, 'overflow-hidden')}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-[#eadfd6] px-4 py-4 sm:px-5">
            <h2 className="text-lg font-semibold text-brand-ink sm:text-xl">{pick === 6 ? `Today · ${dayLabel(sel.date)}` : dayLabel(sel.date)}</h2>
            <p className="text-sm text-stone-600 sm:text-[15px]">{plural(sel.trips.length)} · {pesoShort(sel.cents / 100)}</p>
          </div>
          {sel.trips.length === 0 ? <p className="px-4 py-8 text-center text-sm text-stone-500">No trips on this day.</p> : (
            <ul className="divide-y divide-[#eadfd6]">
              {sel.trips.map((o) => (
                <li key={o.id} className="flex items-center gap-3 px-4 py-3.5 sm:gap-5 sm:px-5">
                  <span className="w-16 shrink-0 text-sm text-stone-600 sm:w-20 sm:text-[15px]">{fmtTime(o.deliveredAt)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-brand-ink">{o.area}</p>
                    <p className="truncate text-xs text-stone-600 sm:text-sm">{[o.number, kmLabel(o.km), o.codCents ? `COD ${pesoShort(o.codCents / 100)}` : ''].filter(Boolean).join(' · ')}</p>
                  </div>
                  <p className="shrink-0 font-bold text-brand-ink">{pesoShort(o.payCents / 100)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
