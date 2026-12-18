'use client';

// One delivery: what came in, at what cost, each lot's freshness, and (while it waits) Approve / Reject.

import { Barcode, Leaf } from 'lucide-react';
import type { ReceivingLineRow, ReceivingRow } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { useReceiving } from '@/hooks/use-inventory';
import { ProductThumb } from '@/components/product-thumb';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { freshness, type Freshness } from '@/lib/freshness';
import { manilaDateTime } from '@/lib/manila-date';
import { cn } from '@/lib/utils';
import { apiMessage, peso } from '@/app/internal/catalog/_components/form-styles';
import { ReceivingStatusPill } from './receiving-status';

const day = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-PH', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
// Weighed stock is stored in grams but costed per kg.
const per = (unit: string) => (unit === 'kg' ? 'kg' : unit);

const TONE: Record<Freshness['tone'], { chip: string; bar: string; dot: string }> = {
  fresh: { chip: 'bg-emerald-100 text-emerald-800', bar: 'bg-emerald-600', dot: 'border-emerald-600' },
  soon: { chip: 'bg-amber-100 text-amber-900', bar: 'bg-amber-500', dot: 'border-amber-500' },
  expired: { chip: 'bg-red-100 text-red-800', bar: 'bg-red-600', dot: 'border-red-600' },
};

type Props = {
  /** The list row, shown at once while the lines load. */
  row: ReceivingRow | null;
  today: string;
  canApprove: boolean;
  onClose: () => void;
  onApprove: (row: ReceivingRow) => void;
  onReject: (row: ReceivingRow) => void;
};

export function ReceivingSheet({ row, today, canApprove, onClose, onApprove, onReject }: Props) {
  const { data, isFetching, error } = useReceiving(row?.id ?? null);
  const detail = data?.id === row?.id ? data : undefined;
  // The detail is newer than the list row (someone may have decided it meanwhile).
  const shown = detail ?? row;
  const lines = detail?.lines ?? [];

  return (
    <Sheet open={!!row} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full max-w-full gap-0 overflow-y-auto sm:max-w-[540px]">
        {shown && (
          <>
            <SheetHeader className="border-b border-border">
              <SheetDescription className="flex flex-wrap items-center gap-2">
                {shown.number} · Receipt {shown.receiptNo} <ReceivingStatusPill status={shown.status} className="text-xs" />
              </SheetDescription>
              <SheetTitle className="font-display! text-2xl text-foreground! uppercase">{shown.supplierName ?? 'No supplier'}</SheetTitle>
              <p className="text-sm text-muted-foreground">
                Received {manilaDateTime(shown.receivedAt)} by {shown.receivedByName ?? '—'}
              </p>
            </SheetHeader>

            <div className="space-y-3 p-4">
              <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                {shown.lineCount === 1 ? '1 item' : `${shown.lineCount} items`}
              </p>
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {apiMessage(error)}
                </p>
              ) : lines.length === 0 ? (
                <p className="text-sm text-muted-foreground">{isFetching ? 'Loading products…' : 'No products on this delivery.'}</p>
              ) : (
                <ul aria-label="Products received" className="space-y-3">
                  {lines.map((l) => (
                    <LineCard key={l.id} line={l} today={today} />
                  ))}
                </ul>
              )}

              <p className="pt-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">Notes</p>
              <p className="text-sm">{shown.note || 'No notes'}</p>
              {detail?.rejectReason && (
                <p className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
                  Rejected by {detail.decidedByName ?? '—'}: {detail.rejectReason}
                </p>
              )}
            </div>

            <div className="mt-auto space-y-3 border-t border-border bg-muted px-4 py-4">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-sm text-muted-foreground">Total value</p>
                  <p className="font-display text-3xl leading-tight font-semibold text-primary">{peso(shown.totalCents)}</p>
                </div>
                <p className="text-right text-sm text-muted-foreground">
                  {shown.status === 'posted'
                    ? `Posted to stock${detail?.postedAt ? ` · ${manilaDateTime(detail.postedAt)}` : ''}`
                    : shown.status === 'awaiting_approval'
                      ? 'Waiting for approval'
                      : 'Rejected'}
                </p>
              </div>
              {canApprove && shown.status === 'awaiting_approval' && row && (
                <div className="flex gap-2.5">
                  <Button variant="outline" className="h-11 text-destructive" onClick={() => onReject(row)}>
                    Reject
                  </Button>
                  <Button variant="dark" className="h-11 flex-1" onClick={() => onApprove(row)}>
                    Approve &amp; post to stock
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function LineCard({ line: l, today }: { line: ReceivingLineRow; today: string }) {
  const f = freshness(l.receivedDay, l.expiryDate, today);
  const tone = TONE[f.tone];
  return (
    <li aria-label={l.name} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex gap-3 p-3.5">
        <ProductThumb url={l.photoUrl} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{l.name}</p>
          <p className="text-[13px] text-muted-foreground">{l.sku}</p>
        </div>
        <div className="text-right">
          <p className="font-bold whitespace-nowrap">{peso(l.totalCents)}</p>
          <p className="text-[13px] whitespace-nowrap text-muted-foreground">
            <span className="font-semibold text-foreground">{formatQty(l.unit, l.quantity)}</span> × {peso(l.unitCostCents)}/{per(l.unit)}
          </p>
        </div>
      </div>
      <div className="space-y-2.5 border-t border-border bg-muted/60 px-3.5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-[13px]">
            <Barcode className="size-3.5" aria-hidden />
            {l.batchCode ? (
              <>
                <span className="text-muted-foreground">Lot</span> <b>{l.batchCode}</b>
              </>
            ) : (
              <span className="text-muted-foreground">No lot code</span>
            )}
          </span>
          <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold', tone.chip)}>
            <Leaf className="size-3.5" aria-hidden />
            {f.label}
          </span>
        </div>
        <div aria-hidden className="relative h-1.5 rounded-full bg-border">
          <div className={cn('h-1.5 rounded-full', tone.bar)} style={{ width: `${f.percent}%` }} />
          <span
            className={cn('absolute -top-1 size-3.5 -translate-x-1/2 rounded-full border-2 bg-card', tone.dot)}
            style={{ left: `${f.percent}%` }}
          />
        </div>
        <div className="flex justify-between text-[13px] text-muted-foreground">
          <span>
            Received <b className="text-foreground">{day(l.receivedDay)}</b>
          </span>
          <span>
            Expires <b className="text-foreground">{day(l.expiryDate)}</b>
          </span>
        </div>
      </div>
    </li>
  );
}
