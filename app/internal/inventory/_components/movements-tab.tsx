'use client';

// Movements: the stock ledger of one branch, newest first, filtered on the server (at most 500 rows), with CSV export.

import { useDeferredValue, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { MOVEMENT_LABEL, MOVEMENT_TYPES, type MovementRow, type MovementType } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { useMovements } from '@/hooks/use-inventory';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toCsv } from '@/lib/csv';
import { cn } from '@/lib/utils';
import { FIELD, LABEL, apiMessage } from '@/app/internal/catalog/_components/form-styles';

/** Same as services/inventory/movements.ts MOVEMENTS_LIMIT. */
const LIMIT = 500;

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const signed = (m: MovementRow) => `${m.quantity > 0 ? '+' : ''}${formatQty(m.unit, m.quantity)}`;

function downloadCsv(filename: string, rows: string[][]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function MovementsTab({ branchId, today }: { branchId: string; today: string }) {
  const [type, setType] = useState<MovementType | 'all'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [hideSales, setHideSales] = useState(false);
  const q = useDeferredValue(search.trim());
  const badRange = !!from && !!to && from > to;

  const { data: movements = [], isFetching, error } = useMovements({
    branchId,
    hideSales,
    ...(type === 'all' ? {} : { type }),
    ...(!badRange && from ? { from } : {}),
    ...(!badRange && to ? { to } : {}),
    ...(q ? { q } : {}),
  });

  const exportCsv = () =>
    downloadCsv(`movements-${from || 'start'}-to-${to || today}.csv`, [
      ['Date', 'Product', 'Code', 'Type', 'Quantity', 'Reason', 'By'],
      ...movements.map((m) => [when(m.at), m.name, m.sku, MOVEMENT_LABEL[m.type], signed(m), m.reason ?? '', m.byName ?? '']),
    ]);

  return (
    <section className="min-w-0 rounded-xl border border-border bg-card shadow-sm" aria-label="Movements">
      <div className="border-b border-border p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block min-w-[200px] flex-1">
            <span className={LABEL}>Product</span>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                aria-label="Search products"
                placeholder="Name or code"
                className={cn(FIELD, 'h-10 pl-9')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </label>
          <label className="block">
            <span className={LABEL}>Type</span>
            <select aria-label="Type" className={cn(FIELD, 'mt-1 h-10 w-auto')} value={type} onChange={(e) => setType(e.target.value as MovementType | 'all')}>
              <option value="all">All types</option>
              {MOVEMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {MOVEMENT_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={LABEL}>From</span>
            <input type="date" aria-label="From" className={cn(FIELD, 'mt-1 h-10 w-auto')} value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="block">
            <span className={LABEL}>To</span>
            <input type="date" aria-label="To" className={cn(FIELD, 'mt-1 h-10 w-auto')} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label className="flex h-10 items-center gap-2 text-sm text-foreground">
            <input type="checkbox" className="size-4 accent-primary" checked={hideSales} onChange={(e) => setHideSales(e.target.checked)} />
            Hide sales
          </label>
          <Button variant="outline" className="ml-auto" disabled={!movements.length} onClick={exportCsv}>
            <Download /> Export CSV
          </Button>
        </div>
        {badRange && <p className="mt-2 text-sm text-destructive">Pick a start date on or before the end date.</p>}
        {movements.length >= LIMIT && <p className="mt-2 text-sm text-muted-foreground">Showing the newest {LIMIT}. Narrow the dates to see older ones.</p>}
      </div>

      {error ? (
        <p role="alert" className="p-5 text-sm text-destructive">
          {apiMessage(error)}
        </p>
      ) : movements.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">{isFetching ? 'Loading…' : 'No movements match these filters.'}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Date</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>By</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {movements.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="pl-4 text-xs whitespace-nowrap text-muted-foreground">{when(m.at)}</TableCell>
                <TableCell>
                  <p className="font-medium text-foreground">{m.name}</p>
                  <p className="text-xs text-muted-foreground">{m.sku}</p>
                </TableCell>
                <TableCell className="text-sm whitespace-nowrap">{MOVEMENT_LABEL[m.type]}</TableCell>
                <TableCell className={cn('text-right font-semibold whitespace-nowrap', m.quantity < 0 ? 'text-red-700' : 'text-green-800')}>{signed(m)}</TableCell>
                <TableCell className="max-w-[240px] text-sm break-words text-muted-foreground">{m.reason ?? '—'}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{m.byName ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
