'use client';

// Stock levels of one branch: summary boxes that filter, search, then one row per product
// with on hand, reorder point, status and the row actions (Adjust, Batches, Write off).

import { useDeferredValue, useState } from 'react';
import { Layers, Pencil, Search } from 'lucide-react';
import { toast } from 'sonner';
import type { StockRow, StockStatus } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { useStockLevels, useWriteOffExpired } from '@/hooks/use-inventory';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { usePages } from '@/hooks/use-pages';
import { PageBar } from '@/components/page-bar';
import { ProductThumb } from '@/components/product-thumb';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LoadingButton } from '@/components/forms/loading-button';
import { cn } from '@/lib/utils';
import { FIELD, apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { BatchesSheet } from './batches-sheet';
import { AdjustDialog, ReorderDialog } from './adjust-dialog';

const STATUS: Record<StockStatus, { label: string; cls: string }> = {
  in_stock: { label: 'In stock', cls: 'bg-green-100 text-green-900' },
  low: { label: 'Low', cls: 'bg-amber-100 text-amber-900' },
  out: { label: 'Out', cls: 'bg-red-100 text-red-800' },
  expired: { label: 'Expired', cls: 'bg-stone-200 text-foreground' },
};

// Summary boxes, in the order of TECH-STACK §8.7 (Expired right of Out).
const TILES: { key: StockStatus; label: string; hint: string; mark: string }[] = [
  { key: 'in_stock', label: 'In stock', hint: 'Enough on hand', mark: 'border-l-green-700' },
  { key: 'low', label: 'Low', hint: 'At or below reorder point', mark: 'border-l-amber-600' },
  { key: 'out', label: 'Out of stock', hint: 'Nothing left to sell', mark: 'border-l-primary' },
  { key: 'expired', label: 'Expired', hint: 'Write off before counting', mark: 'border-l-brand-ink' },
];

type Sort = 'name' | 'lowest' | 'expired';
const SORTS: { key: Sort; label: string }[] = [
  { key: 'name', label: 'Name A to Z' },
  { key: 'lowest', label: 'Lowest stock first' },
  { key: 'expired', label: 'Most expired first' },
];
const ALL = 'all';
const COLS = 'lg:grid lg:grid-cols-[minmax(0,2.2fr)_120px_130px_150px_minmax(0,320px)] lg:items-center lg:gap-5';

type Props = { branchId: string; initial?: { branchId: string; rows: StockRow[] }; canUpdate: boolean; today: string };

export function StockTab({ branchId, initial, canUpdate, today }: Props) {
  const { data: rows = [], isFetching, error } = useStockLevels(branchId, initial);
  const [show, setShow] = useState<StockStatus | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(ALL);
  const [sort, setSort] = useState<Sort>('name');
  const [batchesOf, setBatchesOf] = useState<StockRow | null>(null);
  const [writeOff, setWriteOff] = useState<StockRow | null>(null);
  const adjust = useFormDialog<StockRow>();
  const reorder = useFormDialog<StockRow>();
  const q = useDeferredValue(search.trim().toLowerCase());

  const categories = [...new Set(rows.map((r) => r.categoryName).filter((c): c is string => !!c))].sort();
  const matches = rows.filter(
    (r) =>
      (!show || r.statuses.includes(show)) &&
      (category === ALL || r.categoryName === category) &&
      (!q || [r.name, r.sku, r.barcode ?? ''].some((v) => v.toLowerCase().includes(q))),
  );
  const sorted =
    sort === 'lowest'
      ? [...matches].sort((a, b) => a.onHand - b.onHand)
      : sort === 'expired'
        ? [...matches].sort((a, b) => b.expiredQty - a.expiredQty)
        : matches;
  const pages = usePages(sorted);
  const { firstPage } = pages;
  const count = (k: StockStatus) => rows.filter((r) => r.statuses.includes(k)).length;

  // Any filter change goes back to page 1.
  function pick<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      firstPage();
    };
  }

  return (
    <section aria-label="Stock levels" className="min-w-0 space-y-4">
      <div role="group" aria-label="Stock summary" className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {TILES.map((t) => {
          const isOn = show === t.key;
          return (
            <button
              key={t.key}
              type="button"
              aria-pressed={isOn}
              onClick={() => pick(setShow)(isOn ? null : t.key)}
              className={cn(
                'flex min-h-24 min-w-0 flex-col justify-between rounded-2xl border border-l-[5px] px-3.5 py-3 text-left sm:min-h-26 sm:px-4.5',
                t.mark,
                isOn ? 'border-brand-ink bg-brand-ink text-white' : 'border-border bg-card hover:bg-muted',
              )}
            >
              <span className="text-sm font-semibold">{t.label}</span>
              <span className="font-display text-3xl leading-tight font-semibold sm:text-4xl">{count(t.key)}</span>
              <span className="text-[13px] opacity-80">{t.hint}</span>
            </button>
          );
        })}
      </div>

      <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <div className="flex flex-wrap gap-3 p-3.5 sm:p-5">
          <label className="relative block min-w-0 flex-[1_1_280px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              aria-label="Search products"
              placeholder="Search name, code or barcode"
              value={search}
              onChange={(e) => pick(setSearch)(e.target.value)}
              className={cn(FIELD, 'h-11 pl-10')}
            />
          </label>
          <select
            aria-label="Category"
            value={category}
            onChange={(e) => pick(setCategory)(e.target.value)}
            className={cn(FIELD, 'h-11 w-auto min-w-0 flex-1 sm:w-48 sm:flex-none')}
          >
            <option value={ALL}>All categories</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            aria-label="Sort"
            value={sort}
            onChange={(e) => pick(setSort)(e.target.value as Sort)}
            className={cn(FIELD, 'h-11 w-auto min-w-0 flex-1 sm:w-52 sm:flex-none')}
          >
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {show && (
          <p role="status" className="px-3.5 pb-3 text-sm text-muted-foreground sm:px-5">
            Showing {TILES.find((t) => t.key === show)?.label.toLowerCase()} only: {matches.length}{' '}
            {matches.length === 1 ? 'product' : 'products'}.
            <button type="button" onClick={() => pick(setShow)(null)} className="ml-1.5 min-h-8 font-semibold text-primary hover:underline">
              Show all
            </button>
          </p>
        )}

        {error ? (
          <p role="alert" className="border-t border-border p-5 text-sm text-destructive">
            {apiMessage(error)}
          </p>
        ) : sorted.length === 0 ? (
          <p className="border-t border-border px-4 py-8 text-center text-sm text-muted-foreground">
            {isFetching
              ? 'Loading…'
              : rows.length
                ? 'No products match. Clear the search or pick another box above.'
                : 'No products at this branch yet.'}
          </p>
        ) : (
          <>
            <div
              aria-hidden
              className={cn('hidden border-t border-border bg-muted px-5 py-2.5 text-[13px] font-semibold text-muted-foreground', COLS)}
            >
              <span>Product</span>
              <span className="text-right">On hand</span>
              <span>Reorder at</span>
              <span>Status</span>
              <span />
            </div>
            <ul>
              {pages.rows.map((r) => (
                <StockLine
                  key={r.branchProductId}
                  row={r}
                  canUpdate={canUpdate}
                  onAdjust={adjust.open}
                  onBatches={setBatchesOf}
                  onReorder={reorder.open}
                  onWriteOff={setWriteOff}
                />
              ))}
            </ul>
          </>
        )}
        <PageBar pages={pages} noun="products" />
      </div>

      <BatchesSheet row={batchesOf} onClose={() => setBatchesOf(null)} />
      <AdjustDialog isOpen={adjust.isOpen} row={adjust.record} today={today} onClose={adjust.close} />
      <ReorderDialog isOpen={reorder.isOpen} row={reorder.record} onClose={reorder.close} />
      <WriteOffDialog row={writeOff} onClose={() => setWriteOff(null)} />
    </section>
  );
}

type LineProps = {
  row: StockRow;
  canUpdate: boolean;
  onAdjust: (r: StockRow) => void;
  onBatches: (r: StockRow) => void;
  onReorder: (r: StockRow) => void;
  onWriteOff: (r: StockRow) => void;
};

function StockLine({ row: r, canUpdate, onAdjust, onBatches, onReorder, onWriteOff }: LineProps) {
  const isOut = r.statuses.includes('out');
  const isLow = r.statuses.includes('low');
  const reorderText = r.reorderPoint ? formatQty(r.unit, r.reorderPoint) : 'Not set';
  const onHand = (
    <span className={cn('text-lg font-bold whitespace-nowrap lg:text-right', isOut ? 'text-destructive' : isLow ? 'text-amber-800' : '')}>
      {formatQty(r.unit, r.onHand)}
    </span>
  );
  const reorder = canUpdate ? (
    <button
      type="button"
      aria-label={`Reorder point of ${r.name}`}
      onClick={() => onReorder(r)}
      className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-foreground hover:bg-muted"
    >
      {reorderText}
      <Pencil className="size-3.5 text-muted-foreground" aria-hidden />
    </button>
  ) : (
    <span className="text-sm">{reorderText}</span>
  );
  const pills = (
    <span className="flex flex-wrap gap-1">
      {r.statuses.map((s) => (
        <span key={s} className={cn('rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap', STATUS[s].cls)}>
          {STATUS[s].label}
        </span>
      ))}
    </span>
  );
  const fill = 'max-lg:flex-1';

  return (
    <li
      aria-label={r.name}
      className={cn(
        'flex flex-col gap-2 border-t border-border p-3.5 lg:px-5 lg:py-2.5',
        COLS,
        isOut ? 'bg-destructive/5' : isLow ? 'bg-amber-50/70' : '',
      )}
    >
      <div className="flex items-start justify-between gap-3 lg:contents">
        <div className="flex min-w-0 items-center gap-3">
          <ProductThumb url={r.photoUrl} />
          <div className="min-w-0">
            <p className="font-semibold">{r.name}</p>
            <p className="text-[13px] text-muted-foreground">
              {r.sku} · {r.categoryName ?? 'No category'}
            </p>
            {r.expiredQty > 0 && (
              <p className="text-[13px] font-semibold text-destructive">{formatQty(r.unit, r.expiredQty)} expired, not for sale</p>
            )}
          </div>
        </div>
        <div className="text-right lg:contents">
          {onHand}
          <p className="text-xs text-muted-foreground lg:hidden">on hand</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 lg:contents">
        <span className="text-sm text-muted-foreground lg:order-none">
          <span className="lg:hidden">Reorder at </span>
          {reorder}
        </span>
        {pills}
      </div>
      <div className="flex gap-2 lg:justify-end">
        {canUpdate && (
          <Button variant="outline" className={fill} aria-label={`Adjust ${r.name}`} onClick={() => onAdjust(r)}>
            Adjust
          </Button>
        )}
        <Button variant="outline" className={fill} aria-label={`Batches of ${r.name}`} onClick={() => onBatches(r)}>
          <Layers /> Batches
        </Button>
        {canUpdate && r.expiredQty > 0 && (
          <Button
            variant="outline"
            className={cn(fill, 'text-destructive')}
            aria-label={`Write off expired ${r.name}`}
            onClick={() => onWriteOff(r)}
          >
            Write off
          </Button>
        )}
      </div>
    </li>
  );
}

function WriteOffDialog({ row, onClose }: { row: StockRow | null; onClose: () => void }) {
  const writeOff = useWriteOffExpired();
  const [error, setError] = useState('');

  function confirm() {
    if (!row) return;
    setError('');
    writeOff.mutate(
      { branchProductId: row.branchProductId },
      {
        onSuccess: ({ quantity }) => {
          toast.success(`${formatQty(row.unit, quantity)} written off`);
          onClose();
        },
        onError: (err) => setError(apiMessage(err)),
      },
    );
  }

  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Write off expired stock?</DialogTitle>
          <DialogDescription>
            {row && `All expired batches of ${row.name} (${formatQty(row.unit, row.expiredQty)}) go to 0. This is recorded in Movements.`}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <LoadingButton variant="destructive" isLoading={writeOff.isPending} loadingText="Writing off…" onClick={confirm}>
            Write off
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
