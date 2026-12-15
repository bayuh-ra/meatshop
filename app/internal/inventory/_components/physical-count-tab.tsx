'use client';

// Physical count: "Start count" snapshots expected (on hand) for every product of the branch. Staff type what is on
// the shelf (blank = not counted yet), save as they go, then "Complete count": each difference is recorded as a
// count correction in Movements. Extra stock with no batch in date needs an expiry date. Past counts are read-only.

import { useMemo, useRef, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import type { CountDetail, CountLine, CountRow } from '@/types/inventory';
import { formatQty, fromBaseUnits, toCountedUnits, type CountLineInput } from '@/schema/inventory';
import { useCompleteCount, useCount, useCounts, useSaveCountLines, useStartCount } from '@/hooks/use-inventory';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { FIELD, apiMessage } from '@/app/internal/catalog/_components/form-styles';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

type Props = { branchId: string; canCreate: boolean; canUpdate: boolean; today: string };

export function PhysicalCountTab({ branchId, canCreate, canUpdate, today }: Props) {
  const { data: counts = [], isFetching, isLoading, error } = useCounts(branchId);
  const start = useStartCount();
  const [viewId, setViewId] = useState<string | null>(null);
  const [startError, setStartError] = useState('');
  const running = counts.find((c) => c.status === 'in_progress') ?? null;
  const shownId = viewId ?? running?.id ?? null;
  const past = counts.filter((c) => c.status === 'completed');

  function startCount() {
    setStartError('');
    start.mutate(branchId, {
      onSuccess: () => {
        setViewId(null);
        toast.success('Count started');
      },
      onError: (err) => setStartError(apiMessage(err)),
    });
  }

  return (
    <div className="space-y-4">
      <section className="min-w-0 rounded-xl border border-border bg-card shadow-sm" aria-label="Physical Count">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
          <p className="text-sm text-muted-foreground">
            Count what is on the shelf. Differences from the expected quantity are recorded as count corrections.
          </p>
          {canCreate && !running && !isLoading && !error && (
            <LoadingButton onClick={startCount} isLoading={start.isPending} loadingText="Starting…">
              <ClipboardList /> Start count
            </LoadingButton>
          )}
        </div>
        {startError && (
          <p role="alert" className="px-4 pt-3 text-sm text-destructive">
            {startError}
          </p>
        )}
        {error ? (
          <p role="alert" className="p-5 text-sm text-destructive">
            {apiMessage(error)}
          </p>
        ) : shownId ? (
          <CountPanel key={shownId} id={shownId} canUpdate={canUpdate} today={today} onClose={viewId ? () => setViewId(null) : undefined} />
        ) : (
          <p className="p-5 text-sm text-muted-foreground">{isFetching ? 'Loading…' : 'No count in progress.'}</p>
        )}
      </section>

      <section className="min-w-0 rounded-xl border border-border bg-card shadow-sm" aria-label="Past counts">
        <h2 className="border-b border-border p-4 text-base font-semibold text-foreground">Past counts</h2>
        {past.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">No completed counts yet.</p>
        ) : (
          <PastCounts rows={past} onView={(id) => setViewId(id)} />
        )}
      </section>
    </div>
  );
}

function PastCounts({ rows, onView }: { rows: CountRow[]; onView: (id: string) => void }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">Started</TableHead>
          <TableHead>Completed</TableHead>
          <TableHead>By</TableHead>
          <TableHead className="text-right">Products</TableHead>
          <TableHead className="text-right">Differences</TableHead>
          <TableHead className="pr-4 text-right">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((c) => (
          <TableRow key={c.id}>
            <TableCell className="pl-4 text-sm whitespace-nowrap">{when(c.startedAt)}</TableCell>
            <TableCell className="text-sm whitespace-nowrap text-muted-foreground">{c.completedAt ? when(c.completedAt) : '—'}</TableCell>
            <TableCell className="text-sm text-muted-foreground">{c.countedByName ?? '—'}</TableCell>
            <TableCell className="text-right">{c.lineCount}</TableCell>
            <TableCell className="text-right">{c.differenceCount}</TableCell>
            <TableCell className="pr-4 text-right">
              <Button variant="outline" size="sm" onClick={() => onView(c.id)}>
                View
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

type Edit = { counted: string; expiryDate: string };

/** The typed quantity in base units, null when blank, undefined when it is not a valid quantity. */
function parseCounted(line: CountLine, text: string): number | null | undefined {
  if (text.trim() === '') return null;
  try {
    return toCountedUnits(line.unit, text);
  } catch {
    return undefined;
  }
}

const signed = (line: CountLine, diff: number) => (diff > 0 ? `+${formatQty(line.unit, diff)}` : diff < 0 ? `−${formatQty(line.unit, -diff)}` : '0');

function CountPanel({ id, canUpdate, today, onClose }: { id: string; canUpdate: boolean; today: string; onClose?: () => void }) {
  const { data, error, isLoading } = useCount(id);
  if (error) {
    return (
      <p role="alert" className="p-5 text-sm text-destructive">
        {apiMessage(error)}
      </p>
    );
  }
  if (isLoading || !data) return <p className="p-5 text-sm text-muted-foreground">Loading…</p>;
  return <CountLines key={`${data.id}-${data.status}`} count={data} editable={canUpdate && data.status === 'in_progress'} today={today} onClose={onClose} />;
}

function CountLines({ count, editable, today, onClose }: { count: CountDetail; editable: boolean; today: string; onClose?: () => void }) {
  const save = useSaveCountLines();
  const complete = useCompleteCount();
  const [edits, setEdits] = useState<Record<string, Edit>>(() =>
    Object.fromEntries(count.lines.map((l) => [l.branchProductId, { counted: l.countedQty === null ? '' : fromBaseUnits(l.unit, l.countedQty), expiryDate: l.expiryDate ?? '' }])),
  );
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  /** The lines of the last save/complete, to place index-keyed field errors (lines.3.counted). */
  const sent = useRef<CountLineInput[]>([]);

  const q = search.trim().toLowerCase();
  const shown = useMemo(
    () => (q ? count.lines.filter((l) => l.name.toLowerCase().includes(q) || l.sku.toLowerCase().includes(q)) : count.lines),
    [count.lines, q],
  );
  const countedNow = count.lines.filter((l) => parseCounted(l, edits[l.branchProductId].counted) != null).length;
  const differences = count.lines.filter((l) => {
    const c = parseCounted(l, edits[l.branchProductId].counted);
    return c != null && c !== l.expectedQty;
  }).length;

  /** Lines whose typed quantity or expiry date differs from what is saved. */
  function changedLines(): CountLineInput[] {
    return count.lines.flatMap((l) => {
      const e = edits[l.branchProductId];
      const typed = parseCounted(l, e.counted);
      if (typed === l.countedQty && (!e.expiryDate || e.expiryDate === l.expiryDate)) return [];
      return [{ branchProductId: l.branchProductId, counted: e.counted.trim() === '' ? null : e.counted.trim(), ...(e.expiryDate ? { expiryDate: e.expiryDate } : {}) }];
    });
  }

  function onError(err: unknown) {
    setError(apiMessage(err));
    const errs: Record<string, string> = {};
    if (err instanceof ApiError && err.fields) {
      for (const [k, v] of Object.entries(err.fields)) {
        const m = /^lines\.(.+)\.(counted|expiryDate|branchProductId)$/.exec(k);
        if (!m) continue;
        // Index keys (lines.3.counted) refer to the sent lines; id keys (lines.<id>.expiryDate) to a product.
        const bp = /^\d+$/.test(m[1]) ? sent.current[Number(m[1])]?.branchProductId : m[1];
        if (bp) errs[`${bp}.${m[2] === 'expiryDate' ? 'expiryDate' : 'counted'}`] = v[0];
      }
    }
    setFieldErrors(errs);
  }

  function onSave() {
    const lines = changedLines();
    sent.current = lines;
    setError('');
    setFieldErrors({});
    if (!lines.length) return toast.info('Nothing to save');
    save.mutate({ id: count.id, lines }, { onSuccess: () => toast.success('Count saved'), onError });
  }

  function onComplete() {
    const lines = changedLines();
    sent.current = lines;
    setError('');
    setFieldErrors({});
    complete.mutate(
      { id: count.id, lines },
      {
        onSuccess: ({ corrections }) => {
          setConfirming(false);
          toast.success(corrections ? `Count completed. ${corrections} correction${corrections === 1 ? '' : 's'} recorded.` : 'Count completed. No differences.');
        },
        onError: (err) => {
          setConfirming(false);
          onError(err);
        },
      },
    );
  }

  const set = (bp: string, patch: Partial<Edit>) => setEdits((e) => ({ ...e, [bp]: { ...e[bp], ...patch } }));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-sm font-semibold text-foreground">
            {count.status === 'in_progress' ? 'Count in progress' : 'Completed count'} · started {when(count.startedAt)}
            {count.countedByName ? ` by ${count.countedByName}` : ''}
          </p>
          <p className="text-sm text-muted-foreground">
            {countedNow} of {count.lines.length} counted · {differences} difference{differences === 1 ? '' : 's'}
            {count.completedAt ? ` · completed ${when(count.completedAt)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            aria-label="Search products"
            placeholder="Search products"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={cn(FIELD, 'h-9 w-56')}
          />
          {onClose && (
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          )}
          {editable && (
            <>
              <LoadingButton variant="outline" onClick={onSave} isLoading={save.isPending} loadingText="Saving…">
                Save
              </LoadingButton>
              <Button onClick={() => setConfirming(true)} disabled={countedNow < count.lines.length || complete.isPending}>
                Complete count
              </Button>
            </>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="px-4 pb-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {editable && (
        <p className="mx-4 mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          Count only stock that is not expired. Write off expired stock on Stock levels first.
        </p>
      )}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Product</TableHead>
            <TableHead className="text-right">Expected</TableHead>
            {editable && <TableHead className="text-right">Expired</TableHead>}
            <TableHead className="text-right">Counted</TableHead>
            <TableHead className="text-right">Difference</TableHead>
            {editable && <TableHead className="pr-4">Expiry date (new stock)</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.length === 0 && (
            <TableRow>
              <TableCell colSpan={editable ? 6 : 4} className="p-5 text-sm text-muted-foreground">
                No products match this search.
              </TableCell>
            </TableRow>
          )}
          {shown.map((l) => {
            const e = edits[l.branchProductId];
            const typed = parseCounted(l, e.counted);
            const diff = typed == null ? null : typed - l.expectedQty;
            const needsExpiry = editable && diff !== null && diff > 0 && !l.hasOpenBatch;
            const countedErr = fieldErrors[`${l.branchProductId}.counted`] ?? (typed === undefined ? 'Check this quantity' : '');
            const expiryErr = fieldErrors[`${l.branchProductId}.expiryDate`];
            return (
              <TableRow key={l.branchProductId}>
                <TableCell className="pl-4">
                  <span className="font-medium text-foreground">{l.name}</span>
                  <span className="block text-xs text-muted-foreground">{l.sku}</span>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">{formatQty(l.unit, l.expectedQty)}</TableCell>
                {editable && (
                  <TableCell className={cn('text-right whitespace-nowrap', l.expiredQty ? 'text-destructive' : 'text-muted-foreground')}>
                    {l.expiredQty ? formatQty(l.unit, l.expiredQty) : '—'}
                  </TableCell>
                )}
                <TableCell className="text-right">
                  {editable ? (
                    <div className="ml-auto w-32">
                      <div className="flex items-center gap-1">
                        <input
                          inputMode="decimal"
                          aria-label={`Counted ${l.name}`}
                          aria-invalid={!!countedErr || undefined}
                          value={e.counted}
                          onChange={(ev) => set(l.branchProductId, { counted: ev.target.value })}
                          className={cn(FIELD, 'h-9 text-right')}
                        />
                        <span className="text-xs text-muted-foreground">{l.unit === 'kg' ? 'kg' : ''}</span>
                      </div>
                      {countedErr && <p className="mt-1 text-left text-xs text-destructive">{countedErr}</p>}
                    </div>
                  ) : l.countedQty === null ? (
                    '—'
                  ) : (
                    formatQty(l.unit, l.countedQty)
                  )}
                </TableCell>
                <TableCell className={cn('text-right whitespace-nowrap', diff ? (diff < 0 ? 'text-destructive' : 'text-primary') : 'text-muted-foreground')}>
                  {diff === null ? '—' : signed(l, diff)}
                </TableCell>
                {editable && (
                  <TableCell className="pr-4">
                    {needsExpiry ? (
                      <div className="w-40">
                        <input
                          type="date"
                          min={today}
                          aria-label={`Expiry date ${l.name}`}
                          aria-invalid={!!expiryErr || undefined}
                          value={e.expiryDate}
                          onChange={(ev) => set(l.branchProductId, { expiryDate: ev.target.value })}
                          className={cn(FIELD, 'h-9')}
                        />
                        {expiryErr && <p className="mt-1 text-xs text-destructive">{expiryErr}</p>}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Dialog open={confirming} onOpenChange={(o) => !o && setConfirming(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Complete this count?</DialogTitle>
            <DialogDescription>
              {differences
                ? `${differences} difference${differences === 1 ? '' : 's'} will be recorded as count corrections and stock will change. A completed count can't be edited.`
                : "No differences. Stock stays the same. A completed count can't be edited."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <LoadingButton isLoading={complete.isPending} loadingText="Completing…" onClick={onComplete}>
              Complete count
            </LoadingButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
