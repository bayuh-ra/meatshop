'use client';

// Changed prices: every price change in a Manila date range, newest first, with CSV export.
// Staff copy these into the iBS POS by hand.

import { useState } from 'react';
import { ArrowRight, Download } from 'lucide-react';
import type { PriceBranch, PriceChange } from '@/types/pricing';
import { usePriceHistory } from '@/hooks/use-pricing';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toCsv } from '@/lib/csv';
import { cn } from '@/lib/utils';
import { FIELD, LABEL, apiMessage, peso } from '@/app/internal/catalog/_components/form-styles';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const money = (cents: number | null) => (cents === null ? '—' : peso(cents));

function downloadCsv(filename: string, rows: string[][]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function HistoryTab({ branches, today }: { branches: PriceBranch[]; today: string }) {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [branchId, setBranchId] = useState('all');
  const badRange = !from || !to || from > to;
  const { data: changes = [], isFetching, error } = usePriceHistory({ from: badRange ? today : from, to: badRange ? today : to, ...(branchId === 'all' ? {} : { branchId }) });

  const exportCsv = (rows: PriceChange[]) =>
    downloadCsv(`changed-prices-${from}-to-${to}.csv`, [
      ['Date', 'Product', 'Code', 'Branch', 'Old', 'New', 'By'],
      ...rows.map((c) => [when(c.at), c.productName ?? '', c.sku ?? '', c.branchName ?? '', money(c.oldCents), money(c.newCents), c.byName ?? '']),
    ]);

  return (
    <section className="min-w-0 rounded-xl border border-border bg-card shadow-sm" aria-label="Changed prices">
      <div className="border-b border-border p-4">
        <h2 className="text-lg font-semibold text-foreground">Retype these into the iBS POS.</h2>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className={LABEL}>From</span>
            <input type="date" aria-label="From" className={cn(FIELD, 'mt-1 h-10 w-auto')} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="block">
            <span className={LABEL}>To</span>
            <input type="date" aria-label="To" className={cn(FIELD, 'mt-1 h-10 w-auto')} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </label>
          {branches.length > 1 && (
            <label className="block">
              <span className={LABEL}>Branch</span>
              <select aria-label="Branch" className={cn(FIELD, 'mt-1 h-10 w-auto')} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                <option value="all">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button variant="outline" className="ml-auto" disabled={!changes.length || badRange} onClick={() => exportCsv(changes)}>
            <Download /> Export CSV
          </Button>
        </div>
        {badRange && <p className="mt-2 text-sm text-destructive">Pick a start date on or before the end date.</p>}
      </div>

      {error ? (
        <p role="alert" className="p-5 text-sm text-destructive">
          {apiMessage(error)}
        </p>
      ) : changes.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">{isFetching ? 'Loading…' : 'No price changes in these dates.'}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Date</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead className="text-right">Old</TableHead>
              <TableHead className="w-0" />
              <TableHead>New</TableHead>
              <TableHead>By</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {changes.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="pl-4 text-xs whitespace-nowrap text-muted-foreground">{when(c.at)}</TableCell>
                <TableCell>
                  <p className="font-medium text-foreground">{c.productName ?? 'Deleted product'}</p>
                  <p className="text-xs text-muted-foreground">{c.sku}</p>
                </TableCell>
                <TableCell className="text-sm">{c.branchName ?? '—'}</TableCell>
                <TableCell className="text-right text-muted-foreground">{money(c.oldCents)}</TableCell>
                <TableCell>
                  <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
                </TableCell>
                <TableCell className="font-semibold text-foreground">{money(c.newCents)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{c.byName ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
