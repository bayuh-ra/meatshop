'use client';

// Movements: the stock ledger of one branch, newest first and grouped by day. Filtered on the server (at most 500 rows).

import { useDeferredValue, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { MOVEMENT_LABEL, MOVEMENT_TYPES, type MovementRow, type MovementType } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { useMovements } from '@/hooks/use-inventory';
import { FilterChips } from '@/components/filter-chips';
import { ProductThumb } from '@/components/product-thumb';
import { Button } from '@/components/ui/button';
import { downloadCsv } from '@/lib/download-csv';
import { addDays, dayLabel, groupByDay, manilaDateTime } from '@/lib/manila-date';
import { cn } from '@/lib/utils';
import { CARD, FIELD, apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { Field } from './field';

/** Same as services/inventory/movements.ts MOVEMENTS_LIMIT. */
const LIMIT = 500;

type Period = 'today' | 'yesterday' | 'week' | 'dates';
const PERIODS: { key: Period; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'dates', label: 'Pick dates' },
];

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' });
const signed = (m: MovementRow) => `${m.quantity > 0 ? '+' : ''}${formatQty(m.unit, m.quantity)}`;
const movementCount = (n: number) => `${n} ${n === 1 ? 'movement' : 'movements'}`;

export function MovementsTab({ branchId, today }: { branchId: string; today: string }) {
  const [period, setPeriod] = useState<Period>('week');
  const [picked, setPicked] = useState({ from: '', to: '' });
  const [type, setType] = useState<MovementType | 'all'>('all');
  const [search, setSearch] = useState('');
  const [hideSales, setHideSales] = useState(false);
  const q = useDeferredValue(search.trim());

  const yesterday = addDays(today, -1);
  const { from, to } =
    period === 'today'
      ? { from: today, to: today }
      : period === 'yesterday'
        ? { from: yesterday, to: yesterday }
        : period === 'week'
          ? { from: addDays(today, -6), to: today }
          : picked;
  const badRange = !!from && !!to && from > to;

  const {
    data: movements = [],
    isFetching,
    error,
  } = useMovements({
    branchId,
    hideSales,
    ...(type === 'all' ? {} : { type }),
    ...(!badRange && from ? { from } : {}),
    ...(!badRange && to ? { to } : {}),
    ...(q ? { q } : {}),
  });
  const stockIn = movements.filter((m) => m.quantity > 0).length;

  const exportCsv = () =>
    downloadCsv(`movements-${from || 'start'}-to-${to || today}.csv`, [
      ['Date', 'Product', 'Code', 'Type', 'Quantity', 'Reason', 'By'],
      ...movements.map((m) => [manilaDateTime(m.at), m.name, m.sku, MOVEMENT_LABEL[m.type], signed(m), m.reason ?? '', m.byName ?? '']),
    ]);

  return (
    <section className="min-w-0 space-y-4" aria-label="Movements">
      <div className={cn(CARD, 'space-y-3')}>
        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-0 flex-[1_1_16rem] max-sm:basis-full">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              aria-label="Search products"
              placeholder="Search name, code or barcode"
              className={cn(FIELD, 'h-11 pl-9')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Type"
            className={cn(FIELD, 'h-11 w-auto min-w-0 flex-1 sm:w-48 sm:flex-none')}
            value={type}
            onChange={(e) => setType(e.target.value as MovementType | 'all')}
          >
            <option value="all">All types</option>
            {MOVEMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {MOVEMENT_LABEL[t]}
              </option>
            ))}
          </select>
          <Button variant="outline" className="h-11" disabled={!movements.length} onClick={exportCsv}>
            <Download /> Export CSV
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FilterChips label="Dates" options={PERIODS} value={period} onChange={setPeriod} />
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-foreground">
            <input type="checkbox" className="size-5 accent-primary" checked={hideSales} onChange={(e) => setHideSales(e.target.checked)} />
            Hide sales
          </label>
        </div>
        {period === 'dates' && (
          <div className="grid max-w-md gap-3 sm:grid-cols-2">
            <Field label="From">
              <input
                type="date"
                className={cn(FIELD, 'h-11')}
                value={picked.from}
                max={picked.to || today}
                onChange={(e) => setPicked({ ...picked, from: e.target.value })}
              />
            </Field>
            <Field label="To">
              <input
                type="date"
                className={cn(FIELD, 'h-11')}
                value={picked.to}
                min={picked.from || undefined}
                onChange={(e) => setPicked({ ...picked, to: e.target.value })}
              />
            </Field>
          </div>
        )}
        {badRange && <p className="text-sm text-destructive">Pick a start date on or before the end date.</p>}
      </div>

      {error ? (
        <p role="alert" className={cn(CARD, 'text-sm text-destructive')}>
          {apiMessage(error)}
        </p>
      ) : movements.length === 0 ? (
        <p className={cn(CARD, 'py-10! text-center text-sm text-muted-foreground')}>
          {isFetching ? 'Loading…' : 'No movements match. Try another date or clear the search.'}
        </p>
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground">
            {movementCount(movements.length)}: {stockIn} stock in, {movements.length - stockIn} stock out.
            {movements.length >= LIMIT && ` Showing the newest ${LIMIT}. Narrow the dates to see older ones.`}
          </p>
          {groupByDay(movements, (m) => m.at).map(({ day, rows }) => (
            <section
              key={day}
              aria-label={dayLabel(day, today)}
              className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
            >
              <h2 className="bg-muted px-4 py-3 text-[15px] font-semibold text-foreground">
                {dayLabel(day, today)} <span className="font-normal text-muted-foreground">· {movementCount(rows.length)}</span>
              </h2>
              <ul className="divide-y divide-border">
                {rows.map((m) => (
                  <MovementLine key={m.id} movement={m} />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </section>
  );
}

/** A row on wide screens; stacked beside the photo on smaller ones. */
function MovementLine({ movement: m }: { movement: MovementRow }) {
  const isIn = m.quantity > 0;
  return (
    <li
      aria-label={`${m.name}, ${MOVEMENT_LABEL[m.type]}`}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 lg:grid-cols-[4.5rem_minmax(0,1.5fr)_9.5rem_minmax(0,2fr)_minmax(0,1fr)_6rem]"
    >
      <time dateTime={m.at} className="text-sm whitespace-nowrap text-muted-foreground max-lg:order-5 max-lg:text-right">
        {time(m.at)}
      </time>
      <div className="flex min-w-0 items-center gap-3 max-lg:order-1">
        <ProductThumb url={m.photoUrl} />
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{m.name}</p>
          <p className="text-sm text-muted-foreground">{m.sku}</p>
        </div>
      </div>
      <span className="max-lg:order-3">
        <span
          className={cn(
            'inline-block rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap',
            isIn ? 'bg-green-100 text-green-900' : m.type === 'sale' ? 'bg-muted text-foreground' : 'bg-amber-100 text-amber-900',
          )}
        >
          {MOVEMENT_LABEL[m.type]}
        </span>
      </span>
      <p className={cn('min-w-0 text-sm break-words text-muted-foreground max-lg:order-6 max-lg:col-span-2', !m.reason && 'max-lg:hidden')}>
        {m.reason ?? '—'}
      </p>
      <p className={cn('min-w-0 text-sm text-muted-foreground max-lg:order-7 max-lg:col-span-2', !m.byName && 'max-lg:hidden')}>
        {m.byName ?? '—'}
      </p>
      <p className={cn('text-right font-bold tabular-nums whitespace-nowrap max-lg:order-2', isIn ? 'text-green-800' : 'text-destructive')}>
        {signed(m)}
      </p>
    </li>
  );
}
