'use client';

// A4 paper for a location, where nobody uses the app.
// Request: the location writes the amount sent and expiry by hand. Delivery: goes with stock sent there, to check and sign.

import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';
import type { TransferLine, TransferRow } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { Button } from '@/components/ui/button';
import { manilaDateTime } from '@/lib/manila-date';

const CELL = 'border border-foreground px-2 py-2.5';

// Only the form prints: the app's menus and these buttons are hidden on paper.
const PRINT_CSS = `@media print {
  @page { size: A4; margin: 14mm; }
  body * { visibility: hidden; }
  #paper-form, #paper-form * { visibility: visible; }
  #paper-form { position: absolute; left: 0; top: 0; width: 100%; box-shadow: none; border: 0; padding: 0; }
}`;

const day = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-PH', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });

/** "Dec 24, 2026" for one lot; with several lots, each with its amount. */
const expiries = (l: TransferLine) =>
  l.batches.length === 1
    ? day(l.batches[0].expiryDate)
    : l.batches.map((b) => `${day(b.expiryDate)} (${formatQty(l.unit, b.quantity)})`).join(', ');

export function PaperForm({ transfer: t, backHref }: { transfer: TransferRow; backHref: string }) {
  const isDelivery = t.toBranch.type === 'storage';
  const title = isDelivery ? 'Stock delivery' : 'Stock request';
  const parties = isDelivery
    ? [
        ['From (branch)', t.fromBranch.name],
        ['Deliver to (location)', t.toBranch.name],
        ['Sent by', t.dispatchedByName ?? '—'],
      ]
    : [
        ['From (location)', t.fromBranch.name],
        ['Send to', t.toBranch.name],
        ['Requested by', t.requestedByName ?? '—'],
      ];
  const signers = isDelivery
    ? ['Prepared by (branch)', 'Delivered by', 'Received by (location)']
    : ['Prepared by (branch)', 'Released by (location)', 'Received by (branch)'];

  return (
    <div className="mx-auto max-w-[860px] space-y-4">
      <style>{PRINT_CSS}</style>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={backHref} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary">
          <ArrowLeft className="size-4" /> Back to transfers
        </Link>
        <Button className="h-11" onClick={() => window.print()}>
          <Printer /> Print
        </Button>
      </div>

      <article
        id="paper-form"
        aria-label={`${title} ${t.number}`}
        className="space-y-6 border border-border bg-card p-8 text-sm text-foreground shadow-sm sm:p-12"
      >
        {/* Not a <header>: the app hides every header element when printing (globals.css). */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-foreground pb-4">
          <div>
            <p className="text-base font-bold">Jovanne’s Meat Shop</p>
            <h1 className="font-display! text-3xl font-bold text-foreground! uppercase">{title}</h1>
          </div>
          <dl className="text-right">
            <dt className="text-xs text-muted-foreground">{isDelivery ? 'Delivery no.' : 'Request no.'}</dt>
            <dd className="text-base font-bold">{t.number}</dd>
            <dt className="mt-1.5 text-xs text-muted-foreground">Date</dt>
            <dd>{manilaDateTime(isDelivery ? (t.dispatchedAt ?? t.createdAt) : t.createdAt)}</dd>
          </dl>
        </div>

        <dl className="grid gap-4 sm:grid-cols-3">
          {parties.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-bold">{value}</dd>
            </div>
          ))}
        </dl>

        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-muted">
              <th className={`${CELL} text-left`}>Product</th>
              <th className={`${CELL} text-left`}>Code</th>
              <th className={`${CELL} text-right`}>{isDelivery ? 'Amount sent' : 'Amount requested'}</th>
              <th className={`${CELL} ${isDelivery ? '' : 'w-32'} text-left`}>{isDelivery ? 'Expiry date' : 'Amount sent'}</th>
              <th className={`${CELL} w-32 text-left`}>{isDelivery ? 'Amount received' : 'Expiry date'}</th>
            </tr>
          </thead>
          <tbody>
            {t.lines.map((l) => (
              <tr key={l.id}>
                <td className={CELL}>{l.name}</td>
                <td className={CELL}>{l.sku}</td>
                <td className={`${CELL} text-right font-semibold whitespace-nowrap`}>{formatQty(l.unit, l.quantity)}</td>
                <td className={CELL}>{isDelivery ? expiries(l) : null}</td>
                <td className={CELL} />
              </tr>
            ))}
          </tbody>
        </table>

        {t.note && (
          <div>
            <p className="text-xs text-muted-foreground">Note</p>
            <p>{t.note}</p>
          </div>
        )}
        <p className="text-muted-foreground">
          {isDelivery
            ? 'Location staff: check each product, write the amount you received, then sign. Return a signed copy to the branch.'
            : 'Location staff: write the amount actually sent and its expiry date for each product. Leave blank if not sent.'}
        </p>

        <div className="grid gap-8 pt-10 sm:grid-cols-3">
          {signers.map((who) => (
            <div key={who}>
              <div className="h-12 border-b border-foreground" />
              <p className="mt-1.5">{who}</p>
              <p className="text-xs text-muted-foreground">Name, signature and date</p>
            </div>
          ))}
        </div>
      </article>
    </div>
  );
}
