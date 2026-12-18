'use client';

// What arrived from a location: one row per product asked for. 0 = not sent; each product sent needs an expiry date.

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import type { TransferLine, TransferRow } from '@/types/inventory';
import { formatQty, fromBaseUnits, toCountedUnits } from '@/schema/inventory';
import { useReceiveFromLocation } from '@/hooks/use-inventory';
import { ApiError } from '@/lib/api-client';
import { PageHeader } from '@/components/page-header';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CARD, FIELD, apiMessage } from '@/app/internal/catalog/_components/form-styles';

type Entry = { quantity: string; expiryDate: string; batchCode: string };
type Props = { transfer: TransferRow; backHref: string; today: string };

const unitOf = (l: TransferLine) => (l.unit === 'kg' ? 'kg' : formatQty(l.unit, 2).split(' ')[1]);

/** Base units typed for a line, or null when it is not a valid amount yet. */
function amount(l: TransferLine, typed: string): number | null {
  try {
    return toCountedUnits(l.unit, typed);
  } catch {
    return null;
  }
}

export function ReceiveFromLocationForm({ transfer: t, backHref, today }: Props) {
  const router = useRouter();
  const save = useReceiveFromLocation();
  const [entries, setEntries] = useState<Record<string, Entry>>(() =>
    Object.fromEntries(t.lines.map((l) => [l.id, { quantity: fromBaseUnits(l.unit, l.quantity), expiryDate: '', batchCode: '' }])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');

  const set = (id: string, patch: Partial<Entry>) => {
    setEntries((e) => ({ ...e, [id]: { ...e[id], ...patch } }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith(`${id}.`))));
  };
  const arrived = t.lines.filter((l) => (amount(l, entries[l.id].quantity) ?? 0) > 0);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const next: Record<string, string> = {};
    for (const l of t.lines) {
      const v = entries[l.id];
      const qty = amount(l, v.quantity);
      if (qty === null) next[`${l.id}.quantity`] = 'Enter an amount (0 if not sent)';
      else if (qty > 0 && !v.expiryDate) next[`${l.id}.expiryDate`] = 'Enter the expiry date';
      else if (qty > 0 && v.expiryDate < today) next[`${l.id}.expiryDate`] = 'Expiry date is in the past';
    }
    if (Object.keys(next).length) return setErrors(next);
    if (!arrived.length) return setFormError('Nothing arrived? Go back and cancel the request instead.');

    save.mutate(
      {
        id: t.id,
        input: {
          lines: t.lines.map((l) => ({
            lineId: l.id,
            quantity: entries[l.id].quantity.trim(),
            ...(entries[l.id].expiryDate ? { expiryDate: entries[l.id].expiryDate } : {}),
            ...(entries[l.id].batchCode.trim() ? { batchCode: entries[l.id].batchCode.trim() } : {}),
          })),
        },
      },
      {
        onSuccess: () => {
          toast.success(`${t.number} received`, { description: `Stock added to ${t.toBranch.name}.` });
          router.push(backHref);
        },
        onError: (err) => {
          // Field errors come back as lines.<index>.<field>; show them on that product's row.
          const fields = err instanceof ApiError ? (err.fields ?? {}) : {};
          const mapped = Object.fromEntries(
            Object.entries(fields).flatMap(([k, v]) => {
              const m = /^lines\.(\d+)\.(\w+)$/.exec(k);
              return m && t.lines[Number(m[1])] ? [[`${t.lines[Number(m[1])].id}.${m[2]}`, v[0]]] : [];
            }),
          );
          setErrors(mapped);
          if (!Object.keys(mapped).length) setFormError(apiMessage(err));
        },
      },
    );
  }

  return (
    <form onSubmit={handleSubmit} aria-label={`Receive ${t.number}`} className="mx-auto max-w-5xl space-y-4" noValidate>
      <Link href={backHref} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary">
        <ArrowLeft className="size-4" /> Back to transfers
      </Link>
      <PageHeader
        eyebrow={`${t.toBranch.name} · ${t.number}`}
        title={`Receive from ${t.fromBranch.name}`}
        description={`Enter what really arrived, using the amounts the location wrote on the form. Stock is added to ${t.toBranch.name} only.`}
      />

      <section aria-label="Products" className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <div className="hidden gap-4 bg-muted px-5 py-3 text-sm font-semibold text-muted-foreground md:grid md:grid-cols-[minmax(0,1.5fr)_130px_170px_170px_170px]">
          <span>Product</span>
          <span>Requested</span>
          <span>Received *</span>
          <span>Expiry date *</span>
          <span>Lot code</span>
        </div>
        <ul className="divide-y divide-border">
          {t.lines.map((l) => {
            const v = entries[l.id];
            const isSent = (amount(l, v.quantity) ?? 1) > 0;
            const err = (f: string) => errors[`${l.id}.${f}`];
            return (
              <li
                key={l.id}
                aria-label={l.name}
                className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1.5fr)_130px_170px_170px_170px] md:items-start md:gap-4"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{l.name}</p>
                  <p className="text-sm text-muted-foreground">{l.sku}</p>
                </div>
                <p className="font-semibold text-foreground md:pt-2.5">
                  <span className="text-sm font-normal text-muted-foreground md:hidden">Requested: </span>
                  {formatQty(l.unit, l.quantity)}
                </p>
                <div>
                  <div className="flex items-center gap-2">
                    <input
                      aria-label="Amount received"
                      inputMode="decimal"
                      aria-invalid={err('quantity') ? true : undefined}
                      className={cn(FIELD, 'h-11 w-28 text-right')}
                      value={v.quantity}
                      onChange={(e) => set(l.id, { quantity: e.target.value })}
                    />
                    <span className="text-sm text-muted-foreground">{unitOf(l)}</span>
                  </div>
                  {err('quantity') && <p className="mt-1 text-sm text-destructive">{err('quantity')}</p>}
                </div>
                <div>
                  <p className="mb-1 text-sm font-semibold text-foreground md:hidden">Expiry date *</p>
                  <input
                    type="date"
                    aria-label="Expiry date"
                    aria-invalid={err('expiryDate') ? true : undefined}
                    className={cn(FIELD, 'h-11 w-full')}
                    min={today}
                    disabled={!isSent}
                    value={isSent ? v.expiryDate : ''}
                    onChange={(e) => set(l.id, { expiryDate: e.target.value })}
                  />
                  {!isSent && <p className="mt-1 text-sm text-muted-foreground">Not sent</p>}
                  {err('expiryDate') && <p className="mt-1 text-sm text-destructive">{err('expiryDate')}</p>}
                </div>
                <div>
                  <p className="mb-1 text-sm font-semibold text-foreground md:hidden">Lot code</p>
                  <input
                    aria-label="Lot code"
                    placeholder="Optional"
                    maxLength={60}
                    className={cn(FIELD, 'h-11 w-full')}
                    disabled={!isSent}
                    value={isSent ? v.batchCode : ''}
                    onChange={(e) => set(l.id, { batchCode: e.target.value })}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      <p className="text-sm text-muted-foreground">
        0 means it was not sent. At least one product must arrive; if nothing came, cancel the request instead.
      </p>

      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      <footer className={cn(CARD, 'flex flex-wrap items-center justify-between gap-3')}>
        <div className="min-w-0">
          <p className="font-bold text-foreground">
            {arrived.length} of {t.lines.length} {t.lines.length === 1 ? 'product' : 'products'} arrived
          </p>
          <p className="text-sm text-muted-foreground">
            {arrived.map((l) => `${formatQty(l.unit, amount(l, entries[l.id].quantity)!)} ${l.name}`).join(' · ') || 'Nothing yet'}
          </p>
        </div>
        <div className="flex gap-2.5 max-sm:w-full">
          <Button asChild variant="outline" className="h-11 max-sm:flex-1">
            <Link href={backHref}>Cancel</Link>
          </Button>
          <LoadingButton type="submit" className="h-11 px-7 max-sm:flex-1" isLoading={save.isPending} loadingText="Saving…">
            Receive into stock
          </LoadingButton>
        </div>
      </footer>
    </form>
  );
}
