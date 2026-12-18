'use client';

// Every delivery of the branch (newest 200) in one flat table: search, supplier, status, pages. A row opens the panel.

import { useDeferredValue, useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { ReceivingRow, ReceivingStatus } from '@/types/inventory';
import { RECEIVING_STATUS_LABEL } from '@/types/inventory';
import { usePages } from '@/hooks/use-pages';
import { FilterChips } from '@/components/filter-chips';
import { PageBar } from '@/components/page-bar';
import { Button } from '@/components/ui/button';
import { downloadCsv } from '@/lib/download-csv';
import { manilaDateTime } from '@/lib/manila-date';
import { itemAmounts, itemNames } from '@/lib/receiving-items';
import { cn } from '@/lib/utils';
import { FIELD, peso } from '@/app/internal/catalog/_components/form-styles';
import { ReceivingStatusPill } from './receiving-status';

/** Same as services/inventory/receiving.ts RECEIVINGS_LIMIT. */
const LIMIT = 200;
const ALL = '';
const COLUMNS = 'lg:grid-cols-[9.5rem_minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1.6fr)_7.5rem_8rem_10.5rem]';

type StatusKey = 'all' | ReceivingStatus;
const STATUSES: { key: StatusKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'posted', label: 'Posted' },
  { key: 'awaiting_approval', label: 'Awaiting' },
  { key: 'rejected', label: 'Rejected' },
];

const supplierOf = (r: ReceivingRow) => r.supplierName ?? 'No supplier';

type Props = { rows: ReceivingRow[]; branchName: string; isLoading: boolean; onView: (row: ReceivingRow) => void };

export function ReceivingHistory({ rows, branchName, isLoading, onView }: Props) {
  const [search, setSearch] = useState('');
  const [supplier, setSupplier] = useState(ALL);
  const [status, setStatus] = useState<StatusKey>('all');
  const q = useDeferredValue(search.trim().toLowerCase());

  const suppliers = [...new Set(rows.map(supplierOf))].sort((a, b) => a.localeCompare(b));
  // Status counts follow the search and supplier, so each tab says what it would show.
  const base = rows.filter(
    (r) =>
      (supplier === ALL || supplierOf(r) === supplier) &&
      (!q || [r.number, r.receiptNo, supplierOf(r), ...r.items.map((i) => i.name)].some((v) => v.toLowerCase().includes(q))),
  );
  const shown = status === 'all' ? base : base.filter((r) => r.status === status);
  const pages = usePages(shown);
  const { firstPage } = pages;
  const count = (k: StatusKey) => (k === 'all' ? base.length : base.filter((r) => r.status === k).length);

  function handleExport() {
    downloadCsv(`receiving-${branchName.toLowerCase().replace(/\W+/g, '-')}.csv`, [
      ['Received', 'RCV no.', 'Receipt no.', 'Supplier', 'Items', 'Value (₱)', 'Received by', 'Status'],
      ...shown.map((r) => [
        manilaDateTime(r.receivedAt),
        r.number,
        r.receiptNo,
        supplierOf(r),
        itemAmounts(r.items),
        (r.totalCents / 100).toFixed(2),
        r.receivedByName ?? '',
        RECEIVING_STATUS_LABEL[r.status],
      ]),
    ]);
  }

  return (
    <section aria-label="Delivery history" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="space-y-3.5 p-3.5 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display! text-2xl font-bold text-foreground! uppercase">Delivery history</h2>
          <Button variant="outline" className="h-10" onClick={handleExport} disabled={!shown.length}>
            <Download /> Export
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative block min-w-0 flex-[1_1_280px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              aria-label="Search deliveries"
              placeholder="Search RCV or receipt no., supplier or product"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                firstPage();
              }}
              className={cn(FIELD, 'h-11 pl-10')}
            />
          </label>
          <select
            aria-label="Supplier"
            value={supplier}
            onChange={(e) => {
              setSupplier(e.target.value);
              firstPage();
            }}
            className={cn(FIELD, 'h-11 max-sm:flex-[1_1_100%] sm:w-64')}
          >
            <option value={ALL}>All suppliers</option>
            {suppliers.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <FilterChips
            label="Status"
            options={STATUSES.map((s) => ({ ...s, count: count(s.key) }))}
            value={status}
            onChange={(s) => {
              setStatus(s);
              firstPage();
            }}
          />
        </div>
      </div>

      <div
        aria-hidden
        className={cn('hidden gap-4 bg-muted px-5 py-3 text-xs font-bold tracking-wide text-muted-foreground uppercase lg:grid', COLUMNS)}
      >
        <span>Received</span>
        <span>RCV no.</span>
        <span>Supplier</span>
        <span>Items</span>
        <span className="text-right">Value</span>
        <span>Received by</span>
        <span>Status</span>
      </div>

      {shown.length === 0 ? (
        <p className="border-t border-border px-4 py-9 text-center text-sm text-muted-foreground">
          {isLoading
            ? 'Loading…'
            : rows.length
              ? 'No deliveries match. Clear the search or pick another status.'
              : 'Nothing received at this branch yet.'}
        </p>
      ) : (
        <ul>
          {pages.rows.map((r) => (
            <li key={r.id} aria-label={`${r.number} ${supplierOf(r)} receipt ${r.receiptNo}`} className="border-t border-border">
              <button
                type="button"
                onClick={() => onView(r)}
                aria-label={`View ${r.number}`}
                className={cn(
                  'grid w-full gap-x-4 gap-y-1 px-3.5 py-3.5 text-left hover:bg-muted sm:px-5 lg:items-center lg:py-4',
                  COLUMNS,
                )}
              >
                <span className="text-sm text-muted-foreground max-lg:order-3 lg:text-[15px] lg:text-foreground">
                  {manilaDateTime(r.receivedAt)}
                </span>
                <span className="font-bold max-lg:order-2 max-lg:text-sm max-lg:font-normal max-lg:text-muted-foreground">
                  {r.number} <span className="font-normal text-muted-foreground">· {r.receiptNo}</span>
                </span>
                <span className="flex items-start justify-between gap-3 font-semibold max-lg:order-1">
                  {supplierOf(r)}
                  <span className="font-bold whitespace-nowrap lg:hidden">{peso(r.totalCents)}</span>
                </span>
                <span className="text-sm max-lg:order-4">{itemNames(r.items)}</span>
                <span className="text-right font-bold max-lg:hidden">{peso(r.totalCents)}</span>
                <span className="text-sm text-muted-foreground max-lg:order-5 lg:text-foreground">{r.receivedByName ?? '—'}</span>
                <span className="max-lg:order-6">
                  <ReceivingStatusPill status={r.status} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <PageBar pages={pages} noun="deliveries" />
      {rows.length >= LIMIT && (
        <p className="border-t border-border px-5 py-3 text-sm text-muted-foreground">Showing the newest {LIMIT} deliveries.</p>
      )}
    </section>
  );
}
