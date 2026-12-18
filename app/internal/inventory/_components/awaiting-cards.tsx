'use client';

// Deliveries over the approval limit: their stock is added once someone with Approve says yes.

import { ArrowRight } from 'lucide-react';
import type { ReceivingRow } from '@/types/inventory';
import { Button } from '@/components/ui/button';
import { manilaDateTime } from '@/lib/manila-date';
import { limitPeso } from '@/lib/receiving-approval';
import { itemAmounts } from '@/lib/receiving-items';
import { peso } from '@/app/internal/catalog/_components/form-styles';

type Props = {
  rows: ReceivingRow[];
  limitCents: number;
  canApprove: boolean;
  onView: (row: ReceivingRow) => void;
  onApprove: (row: ReceivingRow) => void;
  onReject: (row: ReceivingRow) => void;
};

export function AwaitingCards({ rows, limitCents, canApprove, onView, onApprove, onReject }: Props) {
  if (!rows.length) return null;
  return (
    <section aria-label="Awaiting approval" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-display! text-2xl font-bold text-foreground! uppercase sm:text-3xl">Awaiting approval</h2>
        {/* The amount is changed in Settings → Inventory. */}
        <p className="text-muted-foreground">
          {limitCents === 0 ? 'Every delivery waits for approval.' : `Over ${limitPeso(limitCents)}. Stock is added once approved.`}
        </p>
      </div>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => (
          <li
            key={r.id}
            aria-label={`${r.supplierName ?? 'No supplier'} ${r.number} waiting`}
            className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-[17px] font-semibold text-foreground!">{r.supplierName ?? 'No supplier'}</h3>
              <p className="font-display text-2xl leading-none font-semibold whitespace-nowrap sm:text-3xl">{peso(r.totalCents)}</p>
            </div>
            <p className="text-[13px] text-muted-foreground">
              {r.number} · Receipt {r.receiptNo} · {manilaDateTime(r.receivedAt)} · {r.receivedByName ?? '—'}
            </p>
            <p className="text-sm">{itemAmounts(r.items)}</p>
            <button
              type="button"
              onClick={() => onView(r)}
              aria-label={`View details of ${r.number}`}
              className="inline-flex min-h-9 items-center gap-1.5 self-start font-semibold text-brand-accent hover:underline"
            >
              View details <ArrowRight className="size-4" aria-hidden />
            </button>
            {canApprove && (
              <div className="mt-auto flex gap-2.5">
                <Button variant="outline" className="h-11 text-destructive" onClick={() => onReject(r)}>
                  Reject
                </Button>
                <Button variant="dark" className="h-11 flex-1" onClick={() => onApprove(r)}>
                  Approve &amp; post to stock
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
