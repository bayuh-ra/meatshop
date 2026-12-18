'use client';

// Physical count: start a count, type what is on the shelf, submit. Each difference becomes a count correction in
// Movements. Products not counted keep their system quantity. Past counts are read-only.

import { useState } from 'react';
import { ChevronRight, ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import type { CountRow } from '@/types/inventory';
import { useCount, useCounts, useReceivings, useStartCount } from '@/hooks/use-inventory';
import { waitingMessage } from '@/lib/receiving-approval';
import { LoadingButton } from '@/components/forms/loading-button';
import { confirmLeave } from '@/lib/leave-guard';
import { manilaDateTime } from '@/lib/manila-date';
import { cn } from '@/lib/utils';
import { apiMessage, peso } from '@/app/internal/catalog/_components/form-styles';
import { CountSheet } from './count-sheet';

type Props = { branchId: string; canCreate: boolean; canUpdate: boolean; today: string; isBlind: boolean };

export function PhysicalCountTab({ branchId, canCreate, canUpdate, today, isBlind }: Props) {
  const { data: counts = [], isLoading, error } = useCounts(branchId);
  const start = useStartCount();
  // Waiting deliveries block a count (the server answers 409 too): say so up front instead of offering Start.
  const awaiting = useReceivings(branchId).data?.awaiting ?? [];
  const blocked = awaiting.length ? waitingMessage(awaiting.map((r) => r.supplierName ?? 'No supplier')) : null;
  const [viewId, setViewId] = useState<string | null>(null);
  const running = counts.find((c) => c.status === 'in_progress') ?? null;
  const shownId = viewId ?? running?.id ?? null;
  const past = counts.filter((c) => c.status === 'completed');

  // Opening another count closes this one, with any numbers not saved yet.
  async function handleView(id: string) {
    if (await confirmLeave()) setViewId(id);
  }

  if (error)
    return (
      <p role="alert" className="rounded-xl border border-border bg-card p-5 text-sm text-destructive">
        {apiMessage(error)}
      </p>
    );

  return (
    <div className="space-y-6">
      <section aria-label="Physical Count" className="min-w-0">
        {shownId ? (
          <CountPanel
            key={shownId}
            id={shownId}
            canUpdate={canUpdate}
            today={today}
            isBlind={isBlind}
            onClose={viewId ? () => setViewId(null) : undefined}
          />
        ) : (
          <div className="rounded-xl border border-border bg-card px-5 py-10 text-center shadow-sm">
            <p className="font-semibold text-foreground">{isLoading ? 'Loading…' : 'No count in progress.'}</p>
            {!isLoading && (
              <p className="mt-1 text-sm text-muted-foreground">
                Count what is on the shelf. Differences are recorded as count corrections.
              </p>
            )}
            {canCreate && !isLoading && blocked && (
              <p role="status" className="mx-auto mt-4 max-w-md rounded-lg bg-muted px-4 py-3 text-sm font-medium text-foreground">
                {blocked}
              </p>
            )}
            {canCreate && !isLoading && !blocked && (
              <LoadingButton
                className="mt-4 h-11 px-6"
                isLoading={start.isPending}
                loadingText="Starting…"
                onClick={() => start.mutate(branchId, { onSuccess: () => toast.success('Count started') })}
              >
                <ClipboardList /> Start count
              </LoadingButton>
            )}
            {start.error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {apiMessage(start.error)}
              </p>
            )}
          </div>
        )}
      </section>

      <section aria-label="Recent counts" className="min-w-0">
        <h2 className="mb-3 font-display! text-2xl font-bold text-brand-ink uppercase">Recent counts</h2>
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          {past.length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">{isLoading ? 'Loading…' : 'No completed counts yet.'}</p>
          ) : (
            <ul className="divide-y divide-border">
              {past.map((c) => (
                <RecentCount key={c.id} row={c} onView={() => void handleView(c.id)} />
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function RecentCount({ row: c, onView }: { row: CountRow; onView: () => void }) {
  const cents = c.differenceCents;
  return (
    <li>
      <button
        type="button"
        aria-label={`View ${c.label} count, ${manilaDateTime(c.startedAt)}`}
        className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-muted"
        onClick={onView}
      >
        <span className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
          <span className="block">
            <span className="block font-semibold text-foreground">{c.label}</span>
            <span className="block text-sm text-muted-foreground">
              {manilaDateTime(c.startedAt)}
              {c.countedByName ? ` · ${c.countedByName}` : ''}
            </span>
          </span>
          <span className="block text-sm text-muted-foreground">
            {c.countedCount} counted · {c.differenceCount} {c.differenceCount === 1 ? 'difference' : 'differences'}
          </span>
        </span>
        {cents !== null && (
          <span
            className={cn(
              'min-w-20 text-right font-bold tabular-nums',
              cents < 0 ? 'text-destructive' : cents > 0 ? 'text-amber-800' : 'text-muted-foreground',
            )}
          >
            {cents > 0 ? '+' : cents < 0 ? '−' : ''}
            {peso(Math.abs(cents))}
          </span>
        )}
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    </li>
  );
}

type PanelProps = { id: string; canUpdate: boolean; today: string; isBlind: boolean; onClose?: () => void };

function CountPanel({ id, canUpdate, today, isBlind, onClose }: PanelProps) {
  const { data, error } = useCount(id);
  if (!data) {
    return (
      <p
        role={error ? 'alert' : undefined}
        className={cn('rounded-xl border border-border bg-card p-5 text-sm', error ? 'text-destructive' : 'text-muted-foreground')}
      >
        {error ? apiMessage(error) : 'Loading…'}
      </p>
    );
  }
  const isRunning = data.status === 'in_progress';
  return (
    <CountSheet
      key={`${data.id}-${data.status}`}
      count={data}
      isEditable={canUpdate && isRunning}
      isBlind={isBlind && isRunning}
      today={today}
      onClose={onClose}
    />
  );
}
