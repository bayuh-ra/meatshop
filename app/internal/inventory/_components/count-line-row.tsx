'use client';

// One product of a physical count: system quantity, what is on the shelf, and the result.

import { Minus, Plus } from 'lucide-react';
import type { CountLine } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { ProductThumb } from '@/components/product-thumb';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { FIELD } from '@/app/internal/catalog/_components/form-styles';

type Props = {
  line: CountLine;
  counted: string;
  expiryDate: string;
  /** Counted minus system, in base units. null = not counted. */
  difference: number | null;
  needsExpiry: boolean;
  countedError?: string;
  expiryError?: string;
  isEditable: boolean;
  isBlind: boolean;
  today: string;
  onCounted: (text: string) => void;
  onExpiry: (date: string) => void;
  onStep: (by: 1 | -1) => void;
  onEnter: () => void;
};

export function CountLineRow({ line: l, counted, expiryDate, difference, needsExpiry, countedError, expiryError, isEditable, isBlind, today, onCounted, onExpiry, onStep, onEnter }: Props) {
  const isOff = !isBlind && !!difference;
  const result =
    difference === null ? 'Not counted' : isBlind ? 'Counted' : difference === 0 ? 'Matches' : `${difference > 0 ? '+' : '−'}${formatQty(l.unit, Math.abs(difference))}`;
  const ink = difference === null ? 'text-muted-foreground' : !isOff ? 'text-green-800' : difference < 0 ? 'text-destructive' : 'text-amber-800';

  return (
    <li
      data-line={l.branchProductId}
      aria-label={l.name}
      className={cn(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-3 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_6rem_14.5rem_8rem]',
        isOff && (difference < 0 ? 'bg-destructive/5' : 'bg-brand-gold/10'),
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <ProductThumb url={l.photoUrl} />
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{l.name}</p>
          <p className="text-sm text-muted-foreground">
            {l.sku} · {l.categoryName}
          </p>
          {l.expiredQty > 0 && isEditable && <p className="text-sm font-medium text-destructive">{formatQty(l.unit, l.expiredQty)} expired, don&apos;t count it</p>}
        </div>
      </div>

      <div className="text-right">
        <p className="text-xs tracking-wider text-muted-foreground uppercase">System</p>
        <p className="font-semibold whitespace-nowrap text-foreground">{isBlind ? 'Hidden' : formatQty(l.unit, l.expectedQty)}</p>
      </div>

      {isEditable || counted ? (
        <div className="max-lg:col-span-2">
          <div className="flex items-center gap-2">
            {isEditable && (
              <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label={`Less ${l.name}`} onClick={() => onStep(-1)}>
                <Minus />
              </Button>
            )}
            <span className="relative min-w-0 flex-1">
              <input
                inputMode="decimal"
                aria-label={`Counted ${l.name}`}
                aria-invalid={countedError ? true : undefined}
                readOnly={!isEditable}
                placeholder="—"
                className={cn(FIELD, 'h-11 scroll-mb-36 pr-12 font-semibold', difference !== null && (!isOff ? 'border-green-700' : difference < 0 ? 'border-destructive' : 'border-amber-600'))}
                value={counted}
                onChange={(e) => onCounted(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && onEnter()}
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground" aria-hidden>
                {l.unit}
              </span>
            </span>
            {isEditable && (
              <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label={`More ${l.name}`} onClick={() => onStep(1)}>
                <Plus />
              </Button>
            )}
          </div>
          {countedError && <p className="mt-1 text-sm text-destructive">{countedError}</p>}
        </div>
      ) : (
        <span className="max-lg:hidden" />
      )}

      <p className={cn('text-sm font-semibold whitespace-nowrap max-lg:col-span-2 lg:text-right', ink)}>{result}</p>

      {needsExpiry && (
        <label className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-foreground lg:justify-end">
          Expiry date of the extra stock *
          <input
            type="date"
            min={today}
            aria-label={`Expiry date ${l.name}`}
            aria-invalid={expiryError || !expiryDate ? true : undefined}
            readOnly={!isEditable}
            className={cn(FIELD, 'h-11 w-44 font-normal')}
            value={expiryDate}
            onChange={(e) => onExpiry(e.target.value)}
          />
          {expiryError && <span className="text-destructive">{expiryError}</span>}
        </label>
      )}
    </li>
  );
}
