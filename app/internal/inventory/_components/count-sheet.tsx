'use client';

// One physical count: progress, categories, and a line per product to type what is on the shelf.

import { useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ScanBarcode } from 'lucide-react';
import { toast } from 'sonner';
import type { CountDetail, CountLine } from '@/types/inventory';
import { fromBaseUnits, type CountLineInput } from '@/schema/inventory';
import { useCompleteCount, useSaveCountLines } from '@/hooks/use-inventory';
import { useDataTableClient } from '@/hooks/use-data-table-client';
import { useWarnBeforeLeaving } from '@/hooks/use-warn-before-leaving';
import { useConfirm } from '@/components/providers/confirm-provider';
import { DataTablePagination } from '@/components/data-table/data-table-pagination';
import { FilterChips } from '@/components/filter-chips';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { parseCounted, stepCounted } from '@/lib/count-lines';
import { manilaDateTime } from '@/lib/manila-date';
import { qtyCostCents } from '@/lib/product-costs';
import { looksLikeBarcode, matchCode, searchProducts } from '@/lib/product-search';
import { cn } from '@/lib/utils';
import { apiMessage, peso } from '@/app/internal/catalog/_components/form-styles';
import { CountLineRow } from './count-line-row';

const ALL = 'All products';
// The table only pages the rows; each line draws itself.
const NO_COLUMNS: ColumnDef<CountLine>[] = [];

type Edit = { counted: string; expiryDate: string };
type Show = 'all' | 'left' | 'differences';
type Props = { count: CountDetail; isEditable: boolean; isBlind: boolean; today: string; onClose?: () => void };

export function CountSheet({ count, isEditable, isBlind, today, onClose }: Props) {
  const { lines } = count;
  const confirm = useConfirm();
  const save = useSaveCountLines();
  const complete = useCompleteCount();
  const [edits, setEdits] = useState<Record<string, Edit>>(() =>
    Object.fromEntries(lines.map((l) => [l.branchProductId, { counted: l.countedQty === null ? '' : fromBaseUnits(l.unit, l.countedQty), expiryDate: l.expiryDate ?? '' }])),
  );
  const [category, setCategory] = useState(ALL);
  const [picked, setShow] = useState<Show>('all');
  // A blind count must not show which products differ.
  const show = isBlind && picked === 'differences' ? 'all' : picked;
  /** The lines of the picked filter, fixed when it is picked so a line stays put while it is being counted. */
  const [showIds, setShowIds] = useState<Set<string> | null>(null);
  const [search, setSearch] = useState('');
  /** The product just scanned; only its line is shown. */
  const [scannedId, setScannedId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; isError?: boolean }>({ text: 'Scan a product to jump to it.' });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const sheetRef = useRef<HTMLDivElement>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  /** The lines of the last save, to place errors that come back by position (lines.3.counted). */
  const sent = useRef<CountLineInput[]>([]);

  const typed = (l: CountLine) => parseCounted(l.unit, edits[l.branchProductId].counted);
  const difference = (l: CountLine) => {
    const qty = typed(l);
    return qty == null ? null : qty - l.expectedQty;
  };
  const needsExpiry = (l: CountLine) => !l.hasOpenBatch && (difference(l) ?? 0) > 0;
  const isCounted = (l: CountLine) => typed(l) != null;
  const matches = (l: CountLine, s: Show) => s === 'all' || (s === 'left' ? !isCounted(l) : !!difference(l));

  const categories = [ALL, ...new Set(lines.map((l) => l.categoryName))];
  const inCategory = (c: string) => lines.filter((l) => c === ALL || l.categoryName === c);
  const here = inCategory(category);
  const countedHere = here.filter(isCounted).length;
  const countedAll = lines.filter(isCounted).length;
  const left = lines.length - countedAll;
  const differences = lines.filter((l) => difference(l)).length;
  const typos = lines.filter((l) => typed(l) === undefined).length;
  const missingDates = lines.filter((l) => needsExpiry(l) && !edits[l.branchProductId].expiryDate).length;
  const changed = changedLines();
  const isBusy = save.isPending || complete.isPending;

  const seesCosts = !isBlind && lines.some((l) => l.unitCostCents !== null);
  const differentHere = here.filter((l) => difference(l));
  const cents = differentHere.reduce((sum, l) => sum + (l.unitCostCents === null ? 0 : qtyCostCents(l.unit, difference(l) ?? 0, l.unitCostCents)), 0);
  const noCost = differentHere.filter((l) => l.unitCostCents === null).length;

  // Must not depend on what is typed: the table goes back to page 1 whenever this list changes.
  const shown = useMemo(() => {
    if (scannedId) return lines.filter((l) => l.branchProductId === scannedId);
    if (search.trim()) return searchProducts(lines, search);
    return lines.filter((l) => (category === ALL || l.categoryName === category) && (show === 'all' || !showIds || showIds.has(l.branchProductId)));
  }, [lines, scannedId, search, category, show, showIds]);
  const { table } = useDataTableClient({ data: shown, columns: NO_COLUMNS, initialPageSize: 20 });

  useWarnBeforeLeaving(isEditable && changed.length > 0, 'Some counts are not saved yet.');

  /** Lines whose typed quantity or expiry date differs from what is saved. */
  function changedLines(): CountLineInput[] {
    return lines.flatMap((l) => {
      const e = edits[l.branchProductId];
      if (typed(l) === l.countedQty && (!e.expiryDate || e.expiryDate === l.expiryDate)) return [];
      return [{ branchProductId: l.branchProductId, counted: e.counted.trim() || null, ...(e.expiryDate ? { expiryDate: e.expiryDate } : {}) }];
    });
  }

  function setLine(id: string, patch: Partial<Edit>) {
    setEdits((cur) => ({ ...cur, [id]: { ...cur[id], ...patch } }));
    setFieldErrors((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => !Object.keys(patch).some((f) => k === `${id}.${f}`))));
  }

  function pick(nextCategory: string, nextShow: Show) {
    setCategory(nextCategory);
    setShow(nextShow);
    setShowIds(nextShow === 'all' ? null : new Set(lines.filter((l) => matches(l, nextShow)).map((l) => l.branchProductId)));
    setSearch('');
    setScannedId(null);
  }

  function handleScan(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      setSearch('');
      setScannedId(null);
    }
    if (e.key !== 'Enter' || !search.trim()) return;
    e.preventDefault();
    const exact = matchCode(lines, search);
    if (exact.length > 1) return setMessage({ text: 'More than one product has this barcode. Pick the right one below.', isError: true });
    const hit = exact[0] ?? (looksLikeBarcode(search) ? undefined : searchProducts(lines, search)[0]);
    if (!hit) {
      setMessage({ text: `No product in this count has the code ${search.trim()}.`, isError: true });
      if (looksLikeBarcode(search)) setSearch('');
      return;
    }
    setSearch('');
    setScannedId(hit.branchProductId);
    setMessage({ text: `${hit.name}: type how many are on the shelf, then press Enter.` });
    setTimeout(() => sheetRef.current?.querySelector<HTMLInputElement>(`[data-line="${hit.branchProductId}"] input`)?.focus(), 0);
  }

  function handleError(err: unknown) {
    setError(apiMessage(err));
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries((err instanceof ApiError && err.fields) || {})) {
      const m = /^lines\.(.+)\.(counted|expiryDate|branchProductId)$/.exec(k);
      if (!m) continue;
      // lines.3.counted is a position in what was sent; lines.<id>.expiryDate names the product.
      const id = /^\d+$/.test(m[1]) ? sent.current[Number(m[1])]?.branchProductId : m[1];
      if (id) next[`${id}.${m[2] === 'expiryDate' ? 'expiryDate' : 'counted'}`] = v[0];
    }
    setFieldErrors(next);
  }

  function handleSave() {
    sent.current = changed;
    setError('');
    setFieldErrors({});
    if (!changed.length) return toast.info('Nothing new to save');
    save.mutate({ id: count.id, lines: changed }, { onSuccess: () => toast.success('Saved. You can continue this count later.'), onError: handleError });
  }

  async function handleSubmit() {
    const isAgreed = await confirm({
      title: `Submit ${countedAll} ${countedAll === 1 ? 'count' : 'counts'}?`,
      description: [
        isBlind ? 'Any differences will change your stock.' : differences ? `${differences} ${differences === 1 ? 'difference' : 'differences'} will change your stock.` : 'No differences. Stock stays the same.',
        left ? `${left} ${left === 1 ? 'product' : 'products'} not counted will keep the system quantity.` : '',
        "A submitted count can't be edited.",
      ].filter(Boolean).join(' '),
      confirmLabel: 'Submit',
    });
    if (!isAgreed) return;
    sent.current = changed;
    setError('');
    setFieldErrors({});
    complete.mutate(
      { id: count.id, lines: changed },
      {
        onSuccess: ({ corrections }) => toast.success(corrections ? `Count submitted. ${corrections} ${corrections === 1 ? 'correction' : 'corrections'} recorded.` : 'Count submitted. No differences.'),
        onError: handleError,
      },
    );
  }

  const percent = here.length ? Math.round((countedHere / here.length) * 100) : 0;
  const status = typos
    ? 'Check the numbers marked in red.'
    : missingDates
      ? 'Add the expiry date of the extra stock.'
      : left
        ? `${left} not counted yet. Uncounted items keep their system quantity.`
        : 'Everything is counted.';

  return (
    <div ref={sheetRef} className="space-y-4">
      <div className="rounded-xl bg-brand-ink p-4 text-white sm:px-5">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.08em] text-brand-gold uppercase">
              {count.status === 'in_progress' ? 'Count in progress' : 'Completed count'} · started {manilaDateTime(count.startedAt)}
              {count.countedByName ? ` · ${count.countedByName}` : ''}
            </p>
            <h2 className="mt-1 font-display! text-3xl leading-tight font-bold text-white uppercase">{category}</h2>
          </div>
          <dl className="flex gap-7">
            <Stat label="Counted">{`${countedHere}/${here.length}`}</Stat>
            {seesCosts && (
              <Stat label="Difference" className={cents < 0 ? 'text-red-300' : 'text-brand-gold'}>
                {cents > 0 ? '+' : cents < 0 ? '−' : ''}
                {peso(Math.abs(cents))}
              </Stat>
            )}
          </dl>
        </div>
        {seesCosts && noCost > 0 && <p className="mt-2 text-sm text-white/80">{noCost} {noCost === 1 ? 'difference has' : 'differences have'} no product cost, so it is not in the peso total.</p>}
        <div role="progressbar" aria-label="Products counted" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="my-3.5 h-1.5 overflow-hidden rounded-full bg-white/25">
          <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
        </div>
        <div role="group" aria-label="Category" className="flex gap-2 overflow-x-auto max-sm:pb-2.5 sm:flex-wrap">
          {categories.map((c) => {
            const list = inCategory(c);
            return (
              <button
                key={c}
                type="button"
                aria-pressed={c === category}
                onClick={() => pick(c, show)}
                className={cn('h-10 shrink-0 rounded-full border px-4 text-sm font-semibold whitespace-nowrap', c === category ? 'border-white bg-white text-brand-ink' : 'border-white/40 text-white hover:bg-white/10')}
              >
                {c}{' '}
                <span className="ml-1 font-normal">
                  {list.filter(isCounted).length}/{list.length}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="space-y-2 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex h-13 min-w-0 flex-[1_1_16rem] items-center gap-3 rounded-xl border-2 border-primary px-4 text-primary focus-within:ring-4 focus-within:ring-primary/15">
              <ScanBarcode className="size-6 shrink-0" aria-hidden />
              <input
                ref={scanRef}
                aria-label="Scan a barcode or find a product"
                placeholder="Scan or find a product"
                autoComplete="off"
                className="h-11 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setScannedId(null);
                }}
                onKeyDown={handleScan}
              />
            </label>
            <FilterChips
              label="Show"
              value={show}
              onChange={(s) => pick(category, s)}
              options={[
                { key: 'all', label: 'All', count: here.length },
                { key: 'left', label: 'Not counted', count: here.length - countedHere },
                // Would give the answer away in a blind count.
                ...(isBlind ? [] : [{ key: 'differences' as const, label: 'Differences', count: differentHere.length }]),
              ]}
            />
          </div>
          {isEditable && (
            <p role="status" className={cn('text-sm', message.isError ? 'font-medium text-destructive' : 'text-muted-foreground')}>
              {message.text}
            </p>
          )}
          {scannedId && (
            <button type="button" className="text-sm font-semibold text-primary hover:underline" onClick={() => setScannedId(null)}>
              Show all products again
            </button>
          )}
        </div>

        {shown.length === 0 ? (
          <p className="border-t border-border px-4 py-8 text-center text-sm text-muted-foreground">No products here. Choose another filter or category.</p>
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {table.getRowModel().rows.map(({ original: l }) => {
              const id = l.branchProductId;
              const e = edits[id];
              const qty = typed(l);
              return (
                <CountLineRow
                  key={id}
                  line={l}
                  counted={e.counted}
                  expiryDate={e.expiryDate}
                  difference={difference(l)}
                  needsExpiry={isEditable && needsExpiry(l)}
                  countedError={fieldErrors[`${id}.counted`] ?? (qty === undefined ? 'Check this number' : undefined)}
                  expiryError={fieldErrors[`${id}.expiryDate`]}
                  isEditable={isEditable && !isBusy}
                  isBlind={isBlind}
                  today={today}
                  onCounted={(counted) => setLine(id, { counted })}
                  onExpiry={(expiryDate) => setLine(id, { expiryDate })}
                  onStep={(by) => setLine(id, { counted: stepCounted(l.unit, e.counted, by, isBlind ? 0 : l.expectedQty) })}
                  onEnter={() => scanRef.current?.focus()}
                />
              );
            })}
          </ul>
        )}
        <div className="border-t border-border px-4 py-3">
          <DataTablePagination table={table} />
        </div>

        {(isEditable || onClose) && (
          <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-b-xl border-t border-border bg-card p-3 shadow-[0_-4px_14px_rgb(0_0_0/0.08)] sm:px-4">
            <div className="min-w-0 flex-[1_1_14rem] text-sm">
              {error ? (
                <p role="alert" className="text-destructive">{error}</p>
              ) : (
                isEditable && <p className={typos || missingDates ? 'text-destructive' : 'text-muted-foreground'}>{status}</p>
              )}
            </div>
            {onClose && (
              <Button variant="outline" className="h-11 px-5" onClick={onClose}>
                Close
              </Button>
            )}
            {isEditable && (
              <>
                <LoadingButton variant="outline" className="h-11 px-5" onClick={handleSave} disabled={isBusy} isLoading={save.isPending} loadingText="Saving…">
                  Save for later
                </LoadingButton>
                <LoadingButton
                  className="h-11 flex-1 px-6 sm:flex-none"
                  onClick={() => void handleSubmit()}
                  disabled={!countedAll || typos > 0 || missingDates > 0 || isBusy}
                  isLoading={complete.isPending}
                  loadingText="Submitting…"
                >
                  Submit {countedAll} {countedAll === 1 ? 'count' : 'counts'}
                </LoadingButton>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold tracking-[0.08em] text-white/80 uppercase">{label}</dt>
      <dd className={cn('font-display text-2xl leading-tight font-semibold whitespace-nowrap sm:text-3xl', className)}>{children}</dd>
    </div>
  );
}
